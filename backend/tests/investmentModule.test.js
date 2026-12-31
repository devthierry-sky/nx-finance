import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { prisma } from '../src/lib/prisma.js'
import {
  replayOperations,
  xirr,
  annualize,
  getPortfolio,
  getMonthlyInvestmentTotals,
  getInvestmentOverview
} from '../src/services/investmentPortfolioService.js'
import * as ledger from '../src/services/investmentLedgerService.js'
import * as investmentService from '../src/services/investmentService.js'
import {
  getQuote,
  refreshQuotesForActor,
  listPriceHistory,
  startAutomaticQuoteRefresh,
  stopAutomaticQuoteRefresh,
  getQuoteRefreshStatus
} from '../src/services/marketData/marketDataService.js'
import { exportSnapshot, importSnapshot, validateImportPayload } from '../src/services/maintenanceService.js'
import { cleanupInvestment, unique, testActor, prepareIntegrationTest } from './helpers.js'

const originalFetch = globalThis.fetch
const originalToken = process.env.BRAPI_TOKEN
const actor = testActor

await prepareIntegrationTest()

after(async () => {
  globalThis.fetch = originalFetch
  if (originalToken === undefined) delete process.env.BRAPI_TOKEN
  else process.env.BRAPI_TOKEN = originalToken
  await prisma.$disconnect()
})

const operation = (type, date, values = {}) => ({
  type,
  date,
  createdAt: `${date}T00:00:00.000Z`,
  ...values
})

test('replay: compra, preço médio, venda parcial e venda total', () => {
  const initial = replayOperations([
    operation('current', '2026-01-01', {}) // tipo desconhecido é ignorado com aviso
  ])
  assert.ok(initial.warnings.length === 1)

  const afterBuys = replayOperations([
    operation('buy', '2026-01-10', { quantity: 10, netAmount: 105 }),
    operation('buy', '2026-02-10', { quantity: 10, netAmount: 200 })
  ])
  assert.equal(afterBuys.quantity, 20)
  assert.equal(afterBuys.cost, 305)

  const afterPartialSell = replayOperations([
    operation('buy', '2026-01-10', { quantity: 10, netAmount: 105 }),
    operation('buy', '2026-02-10', { quantity: 10, netAmount: 200 }),
    operation('sell', '2026-03-10', { quantity: 5, netAmount: 148 })
  ])
  assert.equal(afterPartialSell.quantity, 15)
  assert.equal(afterPartialSell.cost, 228.75)
  assert.equal(afterPartialSell.realized, 71.75)

  const afterFullSell = replayOperations([
    operation('buy', '2026-01-10', { quantity: 10, netAmount: 100 }),
    operation('sell', '2026-03-10', { quantity: 10, netAmount: 130 })
  ])
  assert.equal(afterFullSell.quantity, 0)
  assert.equal(afterFullSell.cost, 0)
  assert.equal(afterFullSell.realized, 30)
})

test('xirr: fluxo simples de um ano retorna ~10%', () => {
  const result = xirr([
    { date: '2025-01-01', amount: -1000 },
    { date: '2026-01-01', amount: 1100 }
  ])

  assert.ok(result !== null)
  assert.ok(Math.abs(result - 0.1) < 0.001, `esperado ~0.1, recebido ${result}`)
})

test('xirr: sem os dois sinais ou período inválido retorna null', () => {
  assert.equal(xirr([{ date: '2025-01-01', amount: -100 }]), null)
  assert.equal(xirr([
    { date: '2025-01-01', amount: -100 },
    { date: '2026-01-01', amount: -50 }
  ]), null)
})

test('annualize converte variação do período em taxa anual', () => {
  const result = annualize(0.1, 365)
  assert.ok(Math.abs(result - 0.1) < 1e-9)
  assert.equal(annualize(-1, 10), null)
})

test('posição inicial de referência: patrimônio e custo conhecidos', async () => {
  const assets = [
    { name: 'TAEE11', type: 'Renda Variável', ticker: 'TAEE11', quantity: 1, average: 39.75, price: 38.87 },
    { name: 'ITSA4', type: 'Renda Variável', ticker: 'ITSA4', quantity: 1, average: 12.65, price: 12.70 },
    { name: 'FIQE3', type: 'Renda Variável', ticker: 'FIQE3', quantity: 1, average: 5.79, price: 7.08 },
    { name: 'MXRF11', type: 'Renda Variável', ticker: 'MXRF11', quantity: 15, average: 9.05, price: 8.62 },
    { name: 'XPCA11', type: 'Renda Variável', ticker: 'XPCA11', quantity: 17, average: 6.53, price: 6.41 },
    { name: 'BTHF11', type: 'Renda Variável', ticker: 'BTHF11', quantity: 5, average: 7.88, price: 7.82 }
  ]

  await assert.rejects(
    prisma.$transaction(async tx => {
      const before = await getPortfolio(testActor, { client: tx })
      let expectedValue = 0
      let expectedCost = 0
      let mxrfInvestmentId = null

      for (const asset of assets) {
        const investment = await tx.investment.create({
          data: {
            userId: testActor.userId,
            name: `${asset.name} ${unique('ref')}`,
            type: asset.type,
            ticker: asset.ticker,
            currentPrice: asset.price,
            amount: 0,
            date: new Date('2026-12-22T00:00:00.000Z')
          }
        })
        await tx.investmentTransaction.create({
          data: {
            investmentId: investment.id,
            type: 'initial_position',
            date: new Date('2026-12-22T00:00:00.000Z'),
            quantity: asset.quantity,
            unitPrice: asset.average,
            grossAmount: asset.quantity * asset.average,
            netAmount: asset.quantity * asset.average
          }
        })
        expectedValue += asset.quantity * asset.price
        expectedCost += asset.quantity * asset.average
        if (asset.ticker === 'MXRF11') mxrfInvestmentId = investment.id
      }

      // Renda fixa: valor atual conhecido (164,70). O custo histórico não foi
      // informado, então NÃO é inventado: usa-se o próprio valor atual.
      const fixedIncome = await tx.investment.create({
        data: {
          userId: testActor.userId,
          name: `CDB Inter ${unique('ref')}`,
          type: 'Renda Fixa',
          institution: 'Banco Inter',
          currentPrice: 164.70,
          amount: 0,
          date: new Date('2026-12-22T00:00:00.000Z')
        }
      })
      await tx.investmentTransaction.create({
        data: {
          investmentId: fixedIncome.id,
          type: 'initial_position',
          date: new Date('2026-12-22T00:00:00.000Z'),
          grossAmount: 164.70,
          netAmount: 164.70
        }
      })
      expectedValue += 164.70
      expectedCost += 164.70

      // Proventos individuais das imagens: a soma é 6,81, enquanto o resumo
      // da plataforma mostra 6,80. A divergência é preservada, sem ajuste.
      const incomeValues = [1.43, 1.53, 0.51, 0.76, 0.18, 0.60, 0.60, 0.60, 0.60]
      const incomeTarget = await tx.investment.findUnique({ where: { id: mxrfInvestmentId } })
      for (const value of incomeValues) {
        await tx.investmentIncome.create({
          data: {
            investmentId: incomeTarget.id,
            type: 'fii_yield',
            paymentDate: new Date('2026-12-14T00:00:00.000Z'),
            grossAmount: value,
            taxes: 0,
            netAmount: value,
            status: 'received'
          }
        })
      }

      const portfolio = await getPortfolio(testActor, { client: tx })
      const summary = portfolio.summary

      // Delta: o banco pode já conter investimentos reais do usuário.
      const close = (actual, expected) => assert.ok(
        Math.abs(actual - expected) < 1e-9,
        `esperado ${expected}, recebido ${actual}`
      )

      close(summary.currentValue - before.summary.currentValue, 500.72)
      close(summary.invested - before.summary.invested, 509.05)
      close(summary.capitalGain - before.summary.capitalGain, -8.33)
      close(summary.incomeReceived - before.summary.incomeReceived, 6.81)

      // Valores informados pela plataforma de origem:
      // patrimônio 500,72 (confere); investido 507,25 e ganho -6,53 exigiriam
      // custo de 162,90 na renda fixa, que não foi informado; proventos 6,80
      // divergem da soma dos itens (6,81).
      assert.ok(Math.abs(expectedValue - 500.72) < 1e-9)
      assert.ok(Math.abs(expectedCost - 509.05) < 1e-9)

      throw new Rollback()
    }, { timeout: 60000 }),
    error => error instanceof Rollback
  )
})

class Rollback extends Error {}

test('integração: compra, venda parcial, venda acima da posição e recálculo', async () => {
  const investment = await investmentService.createInvestment(testActor, {
    name: unique('Ativo'),
    type: 'Renda Variável',
    ticker: 'TEST3',
    amount: 0,
    date: '2026-01-01'
  })

  try {
    await ledger.createInvestmentTransaction(testActor, investment.id, {
      type: 'initial_position', date: '2026-01-01', quantity: 10, unitPrice: 10
    })
    await ledger.createInvestmentTransaction(testActor, investment.id, {
      type: 'buy', date: '2026-02-01', quantity: 10, unitPrice: 20, fees: 5
    })

    let portfolio = await getPortfolio(testActor)
    let position = portfolio.positions.find(item => item.id === investment.id)
    assert.equal(position.quantity, 20)
    assert.equal(position.cost, 305)

    const sell = await ledger.createInvestmentTransaction(testActor, investment.id, {
      type: 'sell', date: '2026-03-01', quantity: 5, unitPrice: 30, fees: 2
    })

    portfolio = await getPortfolio(testActor)
    position = portfolio.positions.find(item => item.id === investment.id)
    assert.equal(position.quantity, 15)
    assert.equal(position.cost, 228.75)
    assert.equal(position.realized, 71.75)

    await assert.rejects(
      ledger.createInvestmentTransaction(testActor, investment.id, {
        type: 'sell', date: '2026-03-02', quantity: 100, unitPrice: 30
      }),
      error => error.code === 'INVESTMENT_POSITION_ERROR'
    )

    // Editar a venda recalcula automaticamente (posição derivada).
    await ledger.updateInvestmentTransaction(testActor, investment.id, sell.id, {
      type: 'sell', date: '2026-03-01', quantity: 2, unitPrice: 30, fees: 2
    })
    portfolio = await getPortfolio(testActor)
    position = portfolio.positions.find(item => item.id === investment.id)
    assert.equal(position.quantity, 18)

    // Excluir a venda devolve a posição ao estado anterior.
    await ledger.deleteInvestmentTransaction(testActor, investment.id, sell.id)
    portfolio = await getPortfolio(testActor)
    position = portfolio.positions.find(item => item.id === investment.id)
    assert.equal(position.quantity, 20)
    assert.equal(position.realized, 0)
  } finally {
    await cleanupInvestment(investment.id)
  }
})

test('integração: proventos previstos não contam como recebidos e duplicados são rejeitados', async () => {
  const investment = await investmentService.createInvestment(testActor, {
    name: unique('Provento'),
    type: 'Renda Variável',
    ticker: 'TEST4',
    amount: 0,
    date: '2026-01-01'
  })

  try {
    await ledger.createInvestmentTransaction(testActor, investment.id, {
      type: 'initial_position', date: '2026-01-01', quantity: 10, unitPrice: 10
    })
    const pending = await ledger.createIncome(testActor, investment.id, {
      type: 'dividend', paymentDate: '2026-02-10', grossAmount: 10, taxes: 1, status: 'pending'
    })
    assert.equal(pending.netAmount, 9)

    let portfolio = await getPortfolio(testActor)
    let position = portfolio.positions.find(item => item.id === investment.id)
    assert.equal(position.incomeReceived, 0)
    assert.equal(position.incomePending, 9)

    await ledger.updateIncome(testActor, investment.id, pending.id, {
      type: 'dividend', paymentDate: '2026-02-10', grossAmount: 10, taxes: 1, status: 'received'
    })

    portfolio = await getPortfolio(testActor)
    position = portfolio.positions.find(item => item.id === investment.id)
    assert.equal(position.incomeReceived, 9)
    assert.equal(position.incomePending, 0)

    const externalId = `ext-${unique('provento')}`
    await ledger.createIncome(testActor, investment.id, {
      type: 'fii_yield', paymentDate: '2026-03-10', grossAmount: 5, externalId, status: 'pending'
    })

    await assert.rejects(
      ledger.createIncome(testActor, investment.id, {
        type: 'fii_yield', paymentDate: '2026-03-10', grossAmount: 5, externalId, status: 'pending'
      }),
      error => error.code === 'P2002'
    )
  } finally {
    await cleanupInvestment(investment.id)
  }
})

test('integração: alocação ideal é validada e persistida', async () => {
  const existing = await prisma.investmentAllocationTarget.findMany()

  try {
    const saved = await ledger.setAllocationTargets(testActor, [
      { assetClass: 'Ações', targetPercent: 20 },
      { assetClass: 'FIIs', targetPercent: 40 },
      { assetClass: 'Renda fixa', targetPercent: 30 },
      { assetClass: 'ETFs', targetPercent: 5 },
      { assetClass: 'Criptomoedas', targetPercent: 5 }
    ])
    assert.equal(saved.find(item => item.assetClass === 'Ações').targetPercent, 20)

    await assert.rejects(
      ledger.setAllocationTargets(testActor, [
        { assetClass: 'Ações', targetPercent: 80 },
        { assetClass: 'FIIs', targetPercent: 40 }
      ]),
      error => error.code === 'INVESTMENT_POSITION_ERROR'
    )
  } finally {
    // Restaura exatamente o estado anterior (inclusive removendo linhas que
    // não existiam), sem deixar resíduos no banco real.
    for (const assetClass of ['Ações', 'FIIs', 'Renda fixa', 'ETFs', 'Criptomoedas', 'Outros']) {
      const previous = existing.find(target => target.assetClass === assetClass)
      if (previous) {
        await prisma.investmentAllocationTarget.update({
          where: { assetClass },
          data: { targetPercent: previous.targetPercent }
        })
      } else {
        await prisma.investmentAllocationTarget.deleteMany({ where: { assetClass } })
      }
    }
  }
})

test('mercado: cache evita chamada repetida e falha preserva a última cotação', async () => {
  process.env.BRAPI_TOKEN = 'test-token'
  const investment = await investmentService.createInvestment(testActor, {
    name: unique('Cotação'),
    type: 'Renda Variável',
    ticker: 'PETR4',
    amount: 0,
    date: '2026-01-01'
  })

  try {
    let calls = 0
    globalThis.fetch = async () => {
      calls += 1
      return new Response(JSON.stringify({
        results: [{
          symbol: 'PETR4',
          regularMarketPrice: 38.5,
          regularMarketTime: '2026-12-22T12:00:00.000Z'
        }]
      }), { status: 200, headers: { 'content-type': 'application/json' } })
    }

    const first = await getQuote('PETR4', { force: true })
    const second = await getQuote('PETR4')
    assert.equal(first.price, 38.5)
    assert.equal(second.cached, true)
    assert.equal(calls, 1)

    await refreshQuotesForActor(actor, { force: true })
    const stored = await prisma.investment.findFirst({ where: { id: investment.id, userId: actor.userId } })
    assert.equal(Number(stored.marketPrice), 38.5)
    assert.ok((await listPriceHistory(actor, investment.id)).length >= 1)

    // Provedor indisponível: mantém a última cotação válida e reporta falha.
    globalThis.fetch = async () => new Response('erro', { status: 500 })
    const result = await refreshQuotesForActor(actor, { force: true })
    const preserved = await prisma.investment.findFirst({ where: { id: investment.id, userId: actor.userId } })
    assert.equal(Number(preserved.marketPrice), 38.5)
    assert.ok(result.failed.some(item => item.investmentId === investment.id))
  } finally {
    await cleanupInvestment(investment.id)
  }
})

test('ativo de renda fixa persiste os metadados do produto', async () => {
  const investment = await investmentService.createInvestment(testActor, {
    name: unique('CDB'),
    type: 'Renda Fixa',
    institution: 'Banco Teste',
    fixedIncomeType: 'CDB',
    indexer: 'CDI',
    rate: 11.5,
    remuneration: 'Pós-fixado',
    liquidity: 'diária',
    maturityDate: '2028-12-31',
    cdiPercent: 1,
    amount: 0,
    date: '2026-01-01'
  })

  try {
    assert.equal(investment.fixedIncomeType, 'CDB')
    assert.equal(investment.indexer, 'CDI')
    assert.equal(investment.rate, 11.5)
    assert.equal(investment.remuneration, 'Pós-fixado')
    assert.equal(investment.liquidity, 'diária')
    assert.equal(investment.maturityDate, '2028-12-31')
  } finally {
    await cleanupInvestment(investment.id)
  }
})

test('backup: operação e provento são restaurados com relacionamentos', async () => {
  const investment = await investmentService.createInvestment(testActor, {
    name: unique('Restore'),
    type: 'Renda Variável',
    ticker: 'REST3',
    amount: 0,
    date: '2026-01-01'
  })

  try {
    const operation = await ledger.createInvestmentTransaction(testActor, investment.id, {
      type: 'buy', date: '2026-02-01', quantity: 5, unitPrice: 20, fees: 1
    })
    const income = await ledger.createIncome(testActor, investment.id, {
      type: 'dividend', paymentDate: '2026-03-10', grossAmount: 4, taxes: 0, status: 'received'
    })

    const snapshot = await exportSnapshot(testActor)

    await assert.rejects(
      prisma.$transaction(async tx => {
        await importSnapshot(
          validateImportPayload({
            mode: 'replace',
            confirmation: 'SUBSTITUIR',
            data: JSON.parse(JSON.stringify(snapshot))
          }),
          { actor: testActor, client: tx }
        )

        const restoredOperation = await tx.investmentTransaction.findUnique({ where: { id: operation.id } })
        const restoredIncome = await tx.investmentIncome.findUnique({ where: { id: income.id } })

        assert.equal(restoredOperation.investmentId, investment.id)
        assert.equal(Number(restoredOperation.netAmount), 101)
        assert.equal(restoredIncome.investmentId, investment.id)
        assert.equal(restoredIncome.status, 'received')

        throw new Rollback()
      }, { timeout: 60000 }),
      error => error instanceof Rollback
    )
  } finally {
    await cleanupInvestment(investment.id)
  }
})

test('investimentos do mês: compras e aportes entram; vendas, resgates, proventos e posição inicial não', async () => {
  const variable = await investmentService.createInvestment(testActor, {
    name: unique('Mensal Variável'),
    type: 'Renda Variável',
    ticker: 'MEN3',
    amount: 0,
    date: '2026-01-01'
  })
  const fixed = await investmentService.createInvestment(testActor, {
    name: unique('Mensal Fixa'),
    type: 'Renda Fixa',
    amount: 0,
    date: '2026-01-01'
  })
  let genericUnlinked
  let genericLinked

  try {
    const before = await getMonthlyInvestmentTotals(testActor)

    genericUnlinked = await prisma.transaction.create({
      data: {
        userId: testActor.userId,
        description: 'Investimento avulso',
        amount: 200,
        type: 'investment',
        date: new Date('2026-12-15T00:00:00.000Z')
      }
    })
    genericLinked = await prisma.transaction.create({
      data: {
        userId: testActor.userId,
        description: 'Aporte legado',
        amount: 300,
        type: 'investment',
        date: new Date('2026-12-20T00:00:00.000Z')
      }
    })

    await ledger.createInvestmentTransaction(testActor, variable.id, {
      type: 'buy', date: '2026-12-01', quantity: 10, unitPrice: 10, fees: 5
    })
    await ledger.createInvestmentTransaction(testActor, variable.id, {
      type: 'sell', date: '2026-12-02', quantity: 2, unitPrice: 15
    })
    await ledger.createInvestmentTransaction(testActor, variable.id, {
      type: 'initial_position', date: '2026-12-03', quantity: 5, unitPrice: 10
    })
    await ledger.createInvestmentTransaction(testActor, fixed.id, {
      type: 'contribution', date: '2026-12-04', amount: 500
    })
    await ledger.createInvestmentTransaction(testActor, fixed.id, {
      type: 'redemption', date: '2026-12-05', amount: 100
    })
    await ledger.createIncome(testActor, fixed.id, {
      type: 'jcp', paymentDate: '2026-12-06', grossAmount: 50, status: 'received'
    })
    await ledger.createInvestmentTransaction(testActor, fixed.id, {
      type: 'buy', date: '2027-01-10', quantity: 1, unitPrice: 20
    })
    // Aporte já espelhado em movimentação genérica: conta uma única vez.
    await prisma.investmentTransaction.create({
      data: {
        investmentId: fixed.id,
        type: 'contribution',
        date: new Date('2026-12-20T00:00:00.000Z'),
        grossAmount: 300,
        netAmount: 300,
        transactionId: genericLinked.id
      }
    })

    const after = await getMonthlyInvestmentTotals(testActor)

    // 105 (compra com taxa) + 500 (aporte) + 300 (aporte espelhado) + 200 (avulsa) = 1105
    assert.equal(after['2026-12'] - (before['2026-12'] ?? 0), 1105)
    assert.equal(after['2027-01'] - (before['2027-01'] ?? 0), 20)
  } finally {
    await prisma.transaction.deleteMany({
      where: {
        userId: testActor.userId,
        id: {
          in: [genericUnlinked?.id, genericLinked?.id].filter(Boolean)
        }
      }
    })
    await cleanupInvestment(variable.id)
    await cleanupInvestment(fixed.id)
  }
})

test('visão simplificada: líquido investido, patrimônio, resultado nominal e mês', async () => {
  const investment = await investmentService.createInvestment(testActor, {
    name: unique('Overview'),
    type: 'Renda Variável',
    ticker: 'OVW3',
    amount: 0,
    date: '2026-01-01'
  })

  try {
    const before = await getInvestmentOverview(testActor)

    await ledger.createInvestmentTransaction(testActor, investment.id, {
      type: 'initial_position', date: '2026-11-01', quantity: 10, unitPrice: 10
    })
    await ledger.createInvestmentTransaction(testActor, investment.id, {
      type: 'buy', date: '2026-12-01', quantity: 5, unitPrice: 20
    })
    await ledger.createInvestmentTransaction(testActor, investment.id, {
      type: 'sell', date: '2026-12-02', quantity: 2, unitPrice: 15
    })
    await prisma.investment.update({
      where: { id: investment.id },
      data: { marketPrice: 18 }
    })

    const overview = await getInvestmentOverview(testActor)
    const position = overview.positions.find(item => item.id === investment.id)

    // 100 (inicial) + 100 (aporte) - 30 (retirada) = 170
    assert.equal(position.netInvested, 170)
    // 13 unidades × R$ 18 = R$ 234
    assert.equal(position.currentValue, 234)
    assert.equal(position.nominalResult, 64)
    // Apenas o aporte do mês entra; retirada e posição inicial não.
    assert.equal(
      overview.summary.monthlyInvestments -
        (before.summary.monthlyInvestments ?? 0),
      100
    )
  } finally {
    await cleanupInvestment(investment.id)
  }
})

test('atualização automática: ligada por padrão com token; MARKET_AUTO_REFRESH_ENABLED=false desliga', () => {
  const token = process.env.BRAPI_TOKEN
  const autoRefresh = process.env.MARKET_AUTO_REFRESH_ENABLED
  stopAutomaticQuoteRefresh()

  try {
    process.env.BRAPI_TOKEN = 'test-token'
    delete process.env.MARKET_AUTO_REFRESH_ENABLED
    const started = startAutomaticQuoteRefresh({ intervalMs: 60000 })
    assert.equal(started.started, true)
    assert.equal(getQuoteRefreshStatus().automaticIntervalMs, 60000)
    assert.equal(startAutomaticQuoteRefresh({ intervalMs: 60000 }).started, false)
    stopAutomaticQuoteRefresh()

    process.env.MARKET_AUTO_REFRESH_ENABLED = 'false'
    const disabled = startAutomaticQuoteRefresh({ intervalMs: 60000 })
    assert.equal(disabled.started, false)
    assert.match(disabled.reason, /desativada/)
  } finally {
    stopAutomaticQuoteRefresh()
    if (token === undefined) delete process.env.BRAPI_TOKEN
    else process.env.BRAPI_TOKEN = token
    if (autoRefresh === undefined) delete process.env.MARKET_AUTO_REFRESH_ENABLED
    else process.env.MARKET_AUTO_REFRESH_ENABLED = autoRefresh
  }
})

test('backup: novas entidades de investimento aparecem no snapshot', async () => {
  const investment = await investmentService.createInvestment(testActor, {
    name: unique('Backup'),
    type: 'Renda Fixa',
    amount: 0,
    date: '2026-01-01'
  })

  try {
    const operation = await ledger.createInvestmentTransaction(testActor, investment.id, {
      type: 'contribution', date: '2026-01-02', amount: 100
    })
    const income = await ledger.createIncome(testActor, investment.id, {
      type: 'jcp', paymentDate: '2026-02-10', grossAmount: 10, status: 'received'
    })
    await prisma.investmentPriceHistory.create({
      data: {
        investmentId: investment.id,
        ticker: 'BACK1',
        price: 10,
        source: 'test',
        quotedAt: new Date('2026-02-01T00:00:00.000Z')
      }
    })
    const benchmark = await prisma.investmentBenchmarkHistory.create({
      data: {
        benchmark: unique('test-benchmark'),
        date: new Date('2026-02-01T00:00:00.000Z'),
        value: 100,
        source: 'test'
      }
    })

    try {
      const snapshot = await exportSnapshot(testActor)
      assert.ok(snapshot.investmentTransactions.some(item => item.id === operation.id))
      assert.ok(snapshot.investmentIncomes.some(item => item.id === income.id))
      assert.ok(snapshot.investmentPriceHistory.some(item => item.investmentId === investment.id))
      // Benchmark é referência global compartilhada: fica fora do backup pessoal.
      assert.equal(snapshot.investmentBenchmarkHistory.length, 0)
      assert.ok(Array.isArray(snapshot.investmentAllocationTargets))
    } finally {
      await prisma.investmentBenchmarkHistory.delete({ where: { id: benchmark.id } })
    }
  } finally {
    await cleanupInvestment(investment.id)
  }
})
