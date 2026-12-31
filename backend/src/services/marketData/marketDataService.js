import { logger } from '../../lib/logger.js'
import { prisma } from '../../lib/prisma.js'
import { brapiProvider, MarketDataError } from './brapiProvider.js'
import { benchmarkProvider, BENCHMARKS } from './benchmarkProvider.js'
import { assertActor, ownerWhere, assertOwnedResource } from '../../lib/scoping.js'
import { resolveAssetClass } from '../../lib/assetClasses.js'

// brapi's free tier refreshes quotes every 30 minutes. Reuse the shared cache
// for that interval so page loads and manual refreshes do not duplicate calls.
const QUOTE_CACHE_TTL_MS = 30 * 60 * 1000
const quoteCache = new Map()

function cacheQuote(ticker, quote) {
  quoteCache.set(ticker.toUpperCase(), { quote, timestamp: Date.now() })
}

function getCachedQuote(ticker, { allowStale = false } = {}) {
  const entry = quoteCache.get(ticker.toUpperCase())
  if (!entry) return null
  if (!allowStale && Date.now() - entry.timestamp > QUOTE_CACHE_TTL_MS) return null
  return entry.quote
}

export async function getQuote(ticker, { force = false } = {}) {
  const key = String(ticker || '').toUpperCase()
  if (!key) throw new MarketDataError('Informe o ticker.', { code: 'INVALID_TICKER', status: 400 })

  if (!force) {
    const cached = getCachedQuote(key)
    if (cached) return { ...cached, cached: true }
  }

  const quote = await brapiProvider.quote(key)
  if (!quote) {
    throw new MarketDataError(`Nenhuma cotação encontrada para ${key}.`, {
      code: 'QUOTE_NOT_FOUND',
      status: 404
    })
  }

  cacheQuote(key, quote)
  return { ...quote, cached: false }
}

const BENCHMARK_FRESH_DAYS = 3

// Mantém CDI/IPCA atualizados para a rentabilidade automática da renda fixa.
// A série é reconstruída desde o primeiro aporte (base única do índice),
// mas só quando o nível mais recente está defasado.
async function refreshBenchmarksIfStale() {
  const latest = await prisma.investmentBenchmarkHistory.findFirst({
    where: { benchmark: 'cdi' },
    orderBy: { date: 'desc' },
    select: { date: true }
  })
  const today = new Date()
  const freshAfter = new Date(today.getTime() - BENCHMARK_FRESH_DAYS * 24 * 60 * 60 * 1000)
  if (latest && new Date(latest.date) >= freshAfter) return { refreshed: false }

  const earliest = await prisma.investmentTransaction.findFirst({
    orderBy: { date: 'asc' },
    select: { date: true }
  })
  const start = earliest?.date && new Date(earliest.date) < new Date(today.getTime() - 400 * 24 * 60 * 60 * 1000)
    ? new Date(earliest.date)
    : new Date(today.getTime() - 400 * 24 * 60 * 60 * 1000)

  const results = await refreshBenchmarks({
    benchmarks: ['cdi', 'ipca'],
    startDate: start.toISOString().slice(0, 10),
    endDate: today.toISOString().slice(0, 10)
  })
  return { refreshed: true, results }
}

async function refreshBenchmarksBestEffort(hasFixedIncome) {
  if (!hasFixedIncome) return
  try {
    await refreshBenchmarksIfStale()
  } catch (error) {
    logger.warn({ err: error }, 'Falha ao atualizar benchmarks (CDI/IPCA)')
  }
}

/**
 * Atualiza cotações apenas dos investimentos do actor.
 */
export async function refreshQuotesForActor(actor, { force = true } = {}) {
  assertActor(actor)
  const investments = await prisma.investment.findMany({
    where: ownerWhere(actor, { ticker: { not: null } }),
    orderBy: { name: 'asc' }
  })

  const updated = []
  const failed = []

  // Sequencial de propósito: respeita limites do provedor.
  for (const investment of investments) {
    const ticker = String(investment.ticker).trim().toUpperCase()
    if (!ticker) continue

    try {
      const quote = await getQuote(ticker, { force })
      const quotedAt = quote.marketTime instanceof Date ? quote.marketTime : new Date()

      await prisma.investment.update({
        where: ownerWhere(actor, { id: investment.id }),
        data: {
          marketPrice: quote.price,
          marketPriceAt: quotedAt,
          marketChange: quote.change,
          marketChangePercent: quote.changePercent,
          marketVolume: quote.volume,
          marketSource: brapiProvider.name
        }
      })

      await prisma.investmentPriceHistory.upsert({
        where: {
          investmentId_source_quotedAt: {
            investmentId: investment.id,
            source: brapiProvider.name,
            quotedAt
          }
        },
        create: {
          investmentId: investment.id,
          ticker,
          price: quote.price,
          change: quote.change,
          changePercent: quote.changePercent,
          volume: quote.volume,
          source: brapiProvider.name,
          quotedAt
        },
        update: {
          price: quote.price,
          change: quote.change,
          changePercent: quote.changePercent,
          volume: quote.volume
        }
      })

      updated.push({ investmentId: investment.id, ticker, price: quote.price, quotedAt })
    } catch (error) {
      failed.push({
        investmentId: investment.id,
        ticker,
        code: error.code ?? 'MARKET_DATA_ERROR',
        message: error.message
      })
    }
  }

  const allInvestments = await prisma.investment.findMany({
    where: ownerWhere(actor),
    select: { type: true, fixedIncomeType: true, indexer: true }
  })
  await refreshBenchmarksBestEffort(allInvestments.some(item => resolveAssetClass(item) === 'Renda fixa'))

  return {
    provider: brapiProvider.name,
    configured: brapiProvider.isConfigured(),
    updated,
    failed
  }
}

/**
 * Rotina de sistema: atualiza TODOS os investimentos com ticker (usa-se apenas em job interno).
 * Nunca altera userId.
 */
export async function refreshAllQuotesSystem({ force = false } = {}) {
  const investments = await prisma.investment.findMany({
    where: { ticker: { not: null } },
    orderBy: { name: 'asc' }
  })

  const updated = []
  const failed = []

  for (const investment of investments) {
    const ticker = String(investment.ticker).trim().toUpperCase()
    if (!ticker) continue

    try {
      const quote = await getQuote(ticker, { force })
      const quotedAt = quote.marketTime instanceof Date ? quote.marketTime : new Date()

      await prisma.investment.update({
        where: { id: investment.id },
        data: {
          marketPrice: quote.price,
          marketPriceAt: quotedAt,
          marketChange: quote.change,
          marketChangePercent: quote.changePercent,
          marketVolume: quote.volume,
          marketSource: brapiProvider.name
        }
      })

      await prisma.investmentPriceHistory.upsert({
        where: {
          investmentId_source_quotedAt: {
            investmentId: investment.id,
            source: brapiProvider.name,
            quotedAt
          }
        },
        create: {
          investmentId: investment.id,
          ticker,
          price: quote.price,
          change: quote.change,
          changePercent: quote.changePercent,
          volume: quote.volume,
          source: brapiProvider.name,
          quotedAt
        },
        update: {
          price: quote.price,
          change: quote.change,
          changePercent: quote.changePercent,
          volume: quote.volume
        }
      })

      updated.push({ investmentId: investment.id, ticker, price: quote.price, quotedAt })
    } catch (error) {
      failed.push({
        investmentId: investment.id,
        ticker,
        code: error.code ?? 'MARKET_DATA_ERROR',
        message: error.message
      })
    }
  }

  const hasFixedIncome = investments.some(item => resolveAssetClass(item) === 'Renda fixa') ||
    await prisma.investment.findFirst({
      where: { OR: [{ type: 'Renda Fixa' }, { fixedIncomeType: { not: null } }] },
      select: { id: true }
    }).then(row => Boolean(row))
  await refreshBenchmarksBestEffort(hasFixedIncome)

  return {
    provider: brapiProvider.name,
    configured: brapiProvider.isConfigured(),
    updated,
    failed
  }
}

export async function syncPriceHistory(actor, investmentId, { range = '3mo' } = {}) {
  assertActor(actor)
  const investment = await assertOwnedResource(prisma, 'investment', investmentId, actor)
  if (!investment.ticker) {
    throw new MarketDataError('O investimento não possui ticker.', {
      code: 'MISSING_TICKER',
      status: 400
    })
  }

  const history = await brapiProvider.history(investment.ticker, range)

  const rows = history.map(point => ({
    investmentId,
    ticker: investment.ticker.toUpperCase(),
    price: point.close,
    change: point.change,
    changePercent: null,
    volume: point.volume,
    source: `${brapiProvider.name}:history`,
    quotedAt: new Date(`${point.date.toISOString().slice(0, 10)}T00:00:00.000Z`)
  }))

  const result = rows.length > 0
    ? await prisma.investmentPriceHistory.createMany({ data: rows, skipDuplicates: true })
    : { count: 0 }

  return { inserted: result.count, received: rows.length }
}

export async function listPriceHistory(actor, investmentId) {
  assertActor(actor)
  await assertOwnedResource(prisma, 'investment', investmentId, actor)

  const history = await prisma.investmentPriceHistory.findMany({
    where: { investmentId },
    orderBy: { quotedAt: 'desc' },
    take: 500
  })

  return history.map(item => ({
    ...item,
    price: Number(item.price),
    change: item.change === null ? null : Number(item.change),
    changePercent: item.changePercent === null ? null : Number(item.changePercent),
    volume: item.volume === null ? null : Number(item.volume),
    quotedAt: item.quotedAt.toISOString()
  }))
}

export async function refreshBenchmarks({ benchmarks = ['cdi', 'ipca'], startDate, endDate } = {}) {
  const requested = benchmarks.filter(benchmark => BENCHMARKS.includes(benchmark))
  const start = startDate ? new Date(startDate) : new Date(Date.now() - 365 * 24 * 60 * 60 * 1000)
  const end = endDate ? new Date(endDate) : new Date()
  const results = []

  for (const benchmark of requested) {
    try {
      const result = await benchmarkProvider.fetch(benchmark, { startDate: start, endDate: end })

      let inserted = 0
      if (result.points.length > 0) {
        await prisma.$transaction(async tx => {
          for (const point of result.points) {
            await tx.investmentBenchmarkHistory.upsert({
              where: {
                benchmark_date: {
                  benchmark,
                  date: new Date(`${point.date}T00:00:00.000Z`)
                }
              },
              create: {
                benchmark,
                date: new Date(`${point.date}T00:00:00.000Z`),
                value: point.value,
                source: result.source
              },
              update: { value: point.value, source: result.source }
            })
            inserted += 1
          }
        })
      }

      results.push({
        benchmark,
        available: result.points.length > 0,
        source: result.source,
        inserted,
        reason: result.reason ?? null
      })
    } catch (error) {
      results.push({
        benchmark,
        available: false,
        source: null,
        inserted: 0,
        reason: error.message
      })
    }
  }

  return results
}

export async function listBenchmarks({ from, to } = {}) {
  const history = await prisma.investmentBenchmarkHistory.findMany({
    where: {
      ...(from || to
        ? {
            date: {
              ...(from ? { gte: new Date(`${from}T00:00:00.000Z`) } : {}),
              ...(to ? { lte: new Date(`${to}T00:00:00.000Z`) } : {})
            }
          }
        : {})
    },
    orderBy: [{ benchmark: 'asc' }, { date: 'asc' }]
  })

  return history.map(item => ({
    ...item,
    date: item.date.toISOString().slice(0, 10),
    value: Number(item.value)
  }))
}

/**
 * Sincroniza proventos do provedor como PREVISTOS (pending).
 * Nunca marca como recebido automaticamente. Idempotente por (investmentId, externalId).
 */
export async function syncDividends(actor, investmentId) {
  assertActor(actor)
  const investment = await assertOwnedResource(prisma, 'investment', investmentId, actor)
  if (!investment.ticker) {
    throw new MarketDataError('O investimento não possui ticker.', {
      code: 'MISSING_TICKER',
      status: 400
    })
  }

  const result = await brapiProvider.dividends(investment.ticker)
  if (!result.available) {
    return { available: false, imported: 0, skipped: 0, reason: result.reason }
  }

  let imported = 0
  let skipped = 0

  for (const item of result.items) {
    if (!item.paymentDate) {
      skipped += 1
      continue
    }

    const existing = await prisma.investmentIncome.findUnique({
      where: { investmentId_externalId: { investmentId, externalId: item.externalId } }
    })

    if (existing) {
      skipped += 1
      continue
    }

    await prisma.investmentIncome.create({
      data: {
        investmentId,
        type: item.type === 'JCP' ? 'jcp' : item.type === 'FII' ? 'fii_yield' : 'dividend',
        exDate: item.exDate,
        paymentDate: item.paymentDate,
        grossAmount: item.amount,
        taxes: 0,
        netAmount: item.amount,
        status: 'pending',
        source: brapiProvider.name,
        externalId: item.externalId
      }
    })
    imported += 1
  }

  return { available: true, imported, skipped, reason: null }
}

const refreshStatus = {
  running: false,
  lastAttemptAt: null,
  lastSuccessAt: null,
  lastError: null,
  lastResult: null,
  automaticIntervalMs: null
}

let refreshPromise = null
let automaticTimer = null
let automaticInitialTimer = null

export function getQuoteRefreshStatus() {
  return {
    ...refreshStatus,
    configured: brapiProvider.isConfigured()
  }
}

/**
 * Executa uma atualização com trava por usuário: nunca há duas em andamento pelo mesmo usuário.
 * Registra última tentativa, último sucesso e último erro.
 */
export async function runUserQuoteRefresh(actor, { force = false, source = 'manual' } = {}) {
  const { userId } = assertActor(actor)

  if (refreshPromise && refreshPromise._userId === userId) {
    return {
      skipped: true,
      reason: 'Já existe uma atualização em andamento.',
      status: getQuoteRefreshStatus()
    }
  }

  refreshStatus.running = true
  refreshStatus.lastAttemptAt = new Date().toISOString()
  refreshStatus.lastError = null

  refreshPromise = refreshQuotesForActor(actor, { force })
    .then(result => {
      refreshStatus.lastSuccessAt = new Date().toISOString()
      refreshStatus.lastResult = {
        provider: result.provider,
        updated: result.updated.length,
        failed: result.failed.length,
        source
      }
      return result
    })
    .catch(error => {
      refreshStatus.lastError = error.message
      throw error
    })
    .finally(() => {
      refreshStatus.running = false
      refreshPromise = null
    })

  refreshPromise._userId = userId
  return refreshPromise
}

/**
 * Rotina periódica simples enquanto o servidor estiver ativo.
 * Atualiza cotações de TODOS os usuários (job de sistema).
 */
export function startAutomaticQuoteRefresh({
  enabled = process.env.MARKET_AUTO_REFRESH_ENABLED !== 'false',
  intervalMs = Number(process.env.MARKET_REFRESH_INTERVAL_MS) || 60 * 60 * 1000
} = {}) {
  if (!enabled) {
    return {
      started: false,
      reason: 'Rotina automática desativada (MARKET_AUTO_REFRESH_ENABLED=false).',
      intervalMs: null
    }
  }

  if (automaticTimer || automaticInitialTimer) {
    return {
      started: false,
      reason: 'Rotina automática já iniciada.',
      intervalMs: refreshStatus.automaticIntervalMs
    }
  }

  if (!brapiProvider.isConfigured()) {
    return { started: false, reason: 'BRAPI_TOKEN não configurado.', intervalMs: null }
  }

  const tick = () => {
    refreshAllQuotesSystem({ force: false }).catch(error => {
      logger.error({ err: error }, 'Falha na atualização automática de cotações')
    })
  }

  // Primeira execução após 10s para não competir com o startup.
  automaticInitialTimer = setTimeout(tick, 10000)
  automaticInitialTimer.unref?.()
  automaticTimer = setInterval(tick, intervalMs)
  automaticTimer.unref?.()
  refreshStatus.automaticIntervalMs = intervalMs

  return { started: true, intervalMs }
}

export function stopAutomaticQuoteRefresh() {
  if (automaticInitialTimer) clearTimeout(automaticInitialTimer)
  if (automaticTimer) clearInterval(automaticTimer)
  automaticInitialTimer = null
  automaticTimer = null
  refreshStatus.automaticIntervalMs = null
}
