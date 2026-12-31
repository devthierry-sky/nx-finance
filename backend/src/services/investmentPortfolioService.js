import { prisma } from '../lib/prisma.js'
import { formatDateOnly } from '../lib/dates.js'
import { ASSET_CLASSES, resolveAssetClass } from '../lib/assetClasses.js'
import { assertActor, ownerWhere, parentOwnerWhere } from '../lib/scoping.js'

const toNumber = value => (value === null || value === undefined ? null : Number(value))
const round = (value, digits = 2) => {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return null
  const factor = 10 ** digits
  return Math.round(Number(value) * factor) / factor
}
const dayMs = 24 * 60 * 60 * 1000
const daysBetween = (from, to) => Math.max(
  1,
  Math.round((new Date(`${to}T00:00:00Z`) - new Date(`${from}T00:00:00Z`)) / dayMs)
)
const monthKey = value => String(value).slice(0, 7)
const monthEnd = (month) => {
  const [year, monthNumber] = month.split('-').map(Number)
  const date = new Date(Date.UTC(year, monthNumber, 0))
  return date.toISOString().slice(0, 10)
}
const addMonth = (month, delta) => {
  const [year, monthNumber] = month.split('-').map(Number)
  const date = new Date(Date.UTC(year, monthNumber - 1 + delta, 1))
  return date.toISOString().slice(0, 7)
}

export class InvestmentPositionError extends Error {
  constructor(message) {
    super(message)
    this.name = 'InvestmentPositionError'
    this.code = 'INVESTMENT_POSITION_ERROR'
  }
}

/**
 * Recalcula a posição a partir das operações ordenadas.
 * quantity/cost/realized são derivados; nunca são persistidos.
 */
export function replayOperations(operations, { until = null } = {}) {
  const timeOf = value => {
    if (!value) return 0
    const date = value instanceof Date ? value : new Date(value)
    return Number.isNaN(date.getTime()) ? 0 : date.getTime()
  }

  const ordered = [...operations].sort((a, b) => {
    const dateDiff = timeOf(a.date) - timeOf(b.date)
    if (dateDiff !== 0) return dateDiff
    return String(a.createdAt ?? '').localeCompare(String(b.createdAt ?? ''))
  })

  let quantity = 0
  let cost = 0
  let realized = 0
  let fees = 0
  let netInvested = 0
  const warnings = []

  for (const operation of ordered) {
    const date = formatDateOnly(operation.date)
    if (until && date > until) break

    const opQuantity = toNumber(operation.quantity) ?? 0
    const net = toNumber(operation.netAmount) ?? 0
    fees += toNumber(operation.fees) ?? 0

    switch (operation.type) {
      case 'buy':
      case 'initial_position': {
        quantity += opQuantity
        cost += net
        netInvested += net
        break
      }
      case 'sell': {
        if (opQuantity > quantity + 1e-8) {
          warnings.push(
            `Venda de ${opQuantity} acima da posição ${round(quantity, 8)} em ${date}.`
          )
        }
        const sellable = Math.min(opQuantity, quantity)
        const removedCost = quantity > 0 ? cost * (sellable / quantity) : 0
        realized += net - removedCost
        quantity = Math.max(0, quantity - sellable)
        cost = Math.max(0, cost - removedCost)
        netInvested -= net
        break
      }
      case 'contribution': {
        cost += net
        netInvested += net
        break
      }
      case 'redemption': {
        const removedCost = Math.min(cost, net)
        realized += net - removedCost
        cost = Math.max(0, cost - removedCost)
        netInvested -= net
        break
      }
      default:
        warnings.push(`Tipo de operação desconhecido: ${operation.type}.`)
    }
  }

  return {
    quantity: round(quantity, 8),
    cost: round(cost),
    realized: round(realized),
    fees: round(fees),
    netInvested: round(netInvested),
    warnings
  }
}

/**
 * XIRR (TIR com datas) por bisseção. Retorna fração anual (0.1 = 10%) ou null.
 */
export function xirr(cashFlows) {
  if (!Array.isArray(cashFlows) || cashFlows.length < 2) return null

  const flows = cashFlows
    .filter(flow => Number.isFinite(Number(flow.amount)) && Number(flow.amount) !== 0)
    .map(flow => ({ date: flow.date, amount: Number(flow.amount) }))
    .sort((a, b) => a.date.localeCompare(b.date))

  if (flows.length < 2) return null
  if (!flows.some(flow => flow.amount > 0) || !flows.some(flow => flow.amount < 0)) return null

  const start = flows[0].date
  const npv = rate => flows.reduce((sum, flow) => {
    const years = daysBetween(start, flow.date) / 365
    return sum + flow.amount / Math.pow(1 + rate, years)
  }, 0)

  let low = -0.9999
  let high = 10
  let lowValue = npv(low)
  let highValue = npv(high)

  if (lowValue * highValue > 0) return null

  for (let iteration = 0; iteration < 200; iteration += 1) {
    const middle = (low + high) / 2
    const middleValue = npv(middle)

    if (Math.abs(middleValue) < 1e-7) return middle
    if (lowValue * middleValue <= 0) {
      high = middle
      highValue = middleValue
    } else {
      low = middle
      lowValue = middleValue
    }
  }

  return (low + high) / 2
}

export function annualize(variationFraction, days) {
  if (!Number.isFinite(variationFraction) || !Number.isFinite(days) || days <= 0) return null
  if (variationFraction <= -1) return null
  return Math.pow(1 + variationFraction, 365 / days) - 1
}

function levelAt(levels, date) {
  let result = null
  for (const level of levels) {
    if (level.date <= date) result = level
    else break
  }
  return result
}

function estimateFixedIncomeValue(parcels, cost, cdiLevels, cdiPercent, today) {
  const totalParcels = parcels.reduce((sum, parcel) => sum + parcel.amount, 0)
  if (totalParcels <= 0 || cost <= 0) return { value: cost, source: cost > 0 ? 'cost' : 'unavailable' }

  const todayLevel = levelAt(cdiLevels, today)
  if (!todayLevel) return { value: cost, source: 'cost' }

  const scale = cost / totalParcels
  let value = 0

  for (const parcel of parcels) {
    const startLevel = levelAt(cdiLevels, parcel.date)
    if (!startLevel || startLevel.value <= 0) {
      value += parcel.amount * scale
      continue
    }
    const ratio = todayLevel.value / startLevel.value
    const factor = Math.pow(ratio, cdiPercent)
    value += parcel.amount * scale * factor
  }

  return { value: round(value), source: 'cdi_estimate' }
}

function buildPriceLookup(priceHistory) {
  const byInvestment = new Map()
  for (const price of priceHistory) {
    if (!byInvestment.has(price.investmentId)) byInvestment.set(price.investmentId, [])
    byInvestment.get(price.investmentId).push({
      date: formatDateOnly(price.quotedAt),
      price: Number(price.price)
    })
  }
  for (const list of byInvestment.values()) {
    list.sort((a, b) => a.date.localeCompare(b.date))
  }
  return byInvestment
}

function priceAt(priceList, date) {
  if (!priceList) return null
  let result = null
  for (const item of priceList) {
    if (item.date <= date) result = item
    else break
  }
  return result
}

function buildCdiLevels(history) {
  return history
    .map(item => ({ date: formatDateOnly(item.date), value: Number(item.value) }))
    .filter(item => item.value > 0)
    .sort((a, b) => a.date.localeCompare(b.date))
}

const CDI_LINKED_FIXED_TYPES = new Set(['CDB', 'LCI', 'LCA'])

// Rentabilidade automática da renda fixa: CDI (com o percentual contratado)
// ou taxa prefixada (% a.a.), aplicada sobre cada parcela desde o aporte.
// Só entra quando o ativo tem remuneração definida (CDI explícito ou título
// tipicamente pós-fixado em CDI); nos demais casos vale preço/custo.
function fixedIncomeEstimate(investment, operations, cost, cdiLevels, today) {
  if (!(cost > 0)) return null

  const parcels = operations
    .filter(operation => ['buy', 'contribution', 'initial_position'].includes(operation.type))
    .map(operation => ({
      date: formatDateOnly(operation.date),
      amount: Number(operation.netAmount)
    }))
    .filter(parcel => parcel.amount > 0 && parcel.date <= today)
  if (parcels.length === 0) return null

  const cdiPercent = toNumber(investment.cdiPercent)
  const indexer = investment.indexer
  const cdiLinked = cdiPercent !== null || indexer === 'CDI' || indexer === 'Híbrido' ||
    CDI_LINKED_FIXED_TYPES.has(investment.fixedIncomeType)

  if (cdiLinked && cdiLevels.length > 0) {
    const estimate = estimateFixedIncomeValue(parcels, cost, cdiLevels, cdiPercent ?? 1, today)
    if (estimate.source === 'cdi_estimate') return estimate
  }

  const rate = toNumber(investment.rate)
  if (rate !== null && rate > 0 && indexer === 'Prefixado') {
    const totalParcels = parcels.reduce((sum, parcel) => sum + parcel.amount, 0)
    if (totalParcels <= 0) return null
    const scale = cost / totalParcels
    let value = 0
    for (const parcel of parcels) {
      const days = Math.max(0, (new Date(`${today}T00:00:00Z`) - new Date(`${parcel.date}T00:00:00Z`)) / dayMs)
      value += parcel.amount * scale * Math.pow(1 + rate / 100, days / 365)
    }
    return { value: round(value), source: 'rate_estimate' }
  }

  return null
}

// Valor manual corrigido pelo usuário (ex.: saldo real no Inter) é âncora:
// vale exatamente na data em que foi salvo e rende automaticamente daí em
// diante (CDI ou taxa prefixada), sem ser sobrescrito pela estimativa.
function manualAnchorEstimate(investment, quantity, cdiLevels, today) {
  const manual = toNumber(investment.currentPrice)
  const anchor = formatDateOnly(investment.currentPriceAt)
  if (manual === null || !anchor) return null

  let factor = 1
  const cdiPercent = toNumber(investment.cdiPercent)
  const indexer = investment.indexer
  const cdiLinked = cdiPercent !== null || indexer === 'CDI' || indexer === 'Híbrido' ||
    CDI_LINKED_FIXED_TYPES.has(investment.fixedIncomeType)

  if (cdiLinked && cdiLevels.length > 0 && anchor < today) {
    const startLevel = levelAt(cdiLevels, anchor)
    const endLevel = levelAt(cdiLevels, today)
    if (startLevel && endLevel && startLevel.value > 0) {
      factor = Math.pow(endLevel.value / startLevel.value, cdiPercent ?? 1)
    }
  } else if (anchor < today) {
    const rate = toNumber(investment.rate)
    if (rate !== null && rate > 0 && indexer === 'Prefixado') {
      const days = Math.max(0, (new Date(`${today}T00:00:00Z`) - new Date(`${anchor}T00:00:00Z`)) / dayMs)
      factor = Math.pow(1 + rate / 100, days / 365)
    }
  }

  const unitValue = manual * factor
  return {
    value: round(quantity > 0 ? quantity * unitValue : unitValue),
    source: 'manual'
  }
}

function automaticFixedIncomeValue(investment, operations, replay, cdiLevels, today) {
  if (resolveAssetClass(investment) !== 'Renda fixa') return null
  return manualAnchorEstimate(investment, replay.quantity ?? 0, cdiLevels, today) ??
    fixedIncomeEstimate(investment, operations, replay.cost ?? 0, cdiLevels, today)
}

function positionValue({ investment, replay, cdiLevels, today }) {
  const quantity = replay.quantity ?? 0
  const cost = replay.cost ?? 0
  const marketPrice = toNumber(investment.marketPrice)
  const manualPrice = toNumber(investment.currentPrice)
  const price = marketPrice ?? manualPrice
  const isFixedIncome = resolveAssetClass(investment) === 'Renda fixa'

  if (isFixedIncome) {
    const estimate = automaticFixedIncomeValue(investment, investment.investmentTransactions, replay, cdiLevels, today)
    if (estimate) return estimate
  }

  if (quantity > 0 && price !== null) {
    return {
      value: round(quantity * price),
      source: marketPrice !== null ? 'market' : 'manual'
    }
  }

  if (quantity <= 0 && price !== null) {
    // Sem quantidade, o valor informado representa o total da posição.
    return { value: round(price), source: marketPrice !== null ? 'market' : 'manual' }
  }

  if (isFixedIncome && cost > 0) {
    const parcels = investment.investmentTransactions
      .filter(operation => ['buy', 'contribution', 'initial_position'].includes(operation.type))
      .map(operation => ({
        date: formatDateOnly(operation.date),
        amount: Number(operation.netAmount)
      }))
      .filter(parcel => parcel.amount > 0)

    const cdiPercent = toNumber(investment.cdiPercent) ?? 1
    return estimateFixedIncomeValue(parcels, cost, cdiLevels, cdiPercent, today)
  }

  if (cost > 0) return { value: cost, source: 'cost' }

  return { value: null, source: 'unavailable' }
}

/**
 * Consolida a carteira inteira a partir dos dados persistidos.
 * Nenhum valor é inventado: quando falta cotação, usa o custo e sinaliza.
 */
export async function getPortfolio(actor, { client = prisma, now = new Date() } = {}) {
  assertActor(actor)
  const today = formatDateOnly(now)

  const investments = await client.investment.findMany({
    where: ownerWhere(actor),
    orderBy: { name: 'asc' }
  })
  const operations = await client.investmentTransaction.findMany({
    where: parentOwnerWhere(actor, 'investment'),
    orderBy: [{ date: 'asc' }, { createdAt: 'asc' }]
  })
  const incomes = await client.investmentIncome.findMany({
    where: parentOwnerWhere(actor, 'investment'),
    orderBy: [{ paymentDate: 'asc' }]
  })
  const priceHistory = await client.investmentPriceHistory.findMany({
    where: parentOwnerWhere(actor, 'investment'),
    orderBy: [{ investmentId: 'asc' }, { quotedAt: 'asc' }]
  })
  const benchmarkHistory = await client.investmentBenchmarkHistory.findMany({
    orderBy: [{ benchmark: 'asc' }, { date: 'asc' }]
  })
  const targets = await client.investmentAllocationTarget.findMany({
    where: ownerWhere(actor)
  })

  const operationsByInvestment = new Map()
  for (const operation of operations) {
    if (!operationsByInvestment.has(operation.investmentId)) {
      operationsByInvestment.set(operation.investmentId, [])
    }
    operationsByInvestment.get(operation.investmentId).push(operation)
  }

  const incomesByInvestment = new Map()
  for (const income of incomes) {
    if (!incomesByInvestment.has(income.investmentId)) {
      incomesByInvestment.set(income.investmentId, [])
    }
    incomesByInvestment.get(income.investmentId).push(income)
  }

  const cdiLevels = buildCdiLevels(
    benchmarkHistory.filter(item => item.benchmark === 'cdi')
  )
  const priceLookup = buildPriceLookup(priceHistory)
  const targetMap = new Map(targets.map(target => [target.assetClass, Number(target.targetPercent)]))

  const positions = investments.map(investment => {
    const investmentOperations = operationsByInvestment.get(investment.id) ?? []
    const replay = replayOperations(investmentOperations)
    const { value, source } = positionValue({
      investment: { ...investment, investmentTransactions: investmentOperations },
      replay,
      cdiLevels,
      today
    })

    const investmentIncomes = incomesByInvestment.get(investment.id) ?? []
    const receivedIncome = round(investmentIncomes
      .filter(income => income.status === 'received')
      .reduce((sum, income) => sum + Number(income.netAmount), 0))
    const pendingIncome = round(investmentIncomes
      .filter(income => income.status === 'pending')
      .reduce((sum, income) => sum + Number(income.netAmount), 0))

    const unrealized = value === null ? null : round(value - replay.cost)
    const totalReturn = round(replay.realized + (unrealized ?? 0) + receivedIncome)
    const returnPercent = replay.cost > 0
      ? round((totalReturn / replay.cost) * 100, 2)
      : null

    const assetClass = resolveAssetClass(investment)

    return {
      id: investment.id,
      name: investment.name,
      ticker: investment.ticker,
      type: investment.type,
      institution: investment.institution,
      notes: investment.notes,
      cdiPercent: toNumber(investment.cdiPercent),
      fixedIncomeType: investment.fixedIncomeType,
      indexer: investment.indexer,
      rate: toNumber(investment.rate),
      remuneration: investment.remuneration,
      liquidity: investment.liquidity,
      maturityDate: formatDateOnly(investment.maturityDate),
      marketPrice: toNumber(investment.marketPrice),
      assetClass,
      quantity: replay.quantity,
      averagePrice: replay.quantity > 0 ? round(replay.cost / replay.quantity, 8) : null,
      currentPrice: toNumber(investment.marketPrice) ?? toNumber(investment.currentPrice),
      manualPrice: toNumber(investment.currentPrice),
      currentPriceAt: investment.currentPriceAt ? formatDateOnly(investment.currentPriceAt) : null,
      marketPriceAt: investment.marketPriceAt,
      currentValue: value,
      valueSource: source,
      cost: replay.cost,
      netInvested: replay.netInvested,
      realized: replay.realized,
      unrealized,
      incomeReceived: receivedIncome,
      incomePending: pendingIncome,
      totalReturn,
      returnPercent,
      fees: replay.fees,
      allocationTargetPercent: targetMap.get(assetClass) ?? 0,
      warnings: replay.warnings
    }
  })

  const valued = positions.filter(position => position.currentValue !== null)
  const totalCurrentValue = round(valued.reduce((sum, position) => sum + position.currentValue, 0))
  const totalInvested = round(positions.reduce((sum, position) => sum + position.cost, 0))
  const totalNetInvested = round(positions.reduce((sum, position) => sum + position.netInvested, 0))
  const realized = round(positions.reduce((sum, position) => sum + position.realized, 0))
  const unrealized = round(positions.reduce((sum, position) => sum + (position.unrealized ?? 0), 0))
  const capitalGain = round(realized + unrealized)
  const incomeReceived = round(positions.reduce((sum, position) => sum + position.incomeReceived, 0))
  const incomePending = round(positions.reduce((sum, position) => sum + position.incomePending, 0))
  const totalReturn = round(capitalGain + incomeReceived)
  const returnPercent = totalInvested > 0 ? round((totalReturn / totalInvested) * 100, 2) : null

  const cashFlows = []
  for (const operation of operations) {
    const date = formatDateOnly(operation.date)
    const net = Number(operation.netAmount)
    if (['buy', 'contribution', 'initial_position'].includes(operation.type)) {
      cashFlows.push({ date, amount: -net })
    } else if (['sell', 'redemption'].includes(operation.type)) {
      cashFlows.push({ date, amount: net })
    }
  }
  for (const income of incomes) {
    if (income.status === 'received') {
      cashFlows.push({ date: formatDateOnly(income.paymentDate), amount: Number(income.netAmount) })
    }
  }
  if (totalCurrentValue > 0) cashFlows.push({ date: today, amount: totalCurrentValue })

  const xirrValue = xirr(cashFlows)
  const firstFlow = cashFlows.map(flow => flow.date).sort()[0]
  const periodDays = firstFlow ? daysBetween(firstFlow, today) : 0

  const evolution = buildEvolution({
    investments,
    operationsByInvestment,
    priceLookup,
    cdiLevels,
    today
  })

  const last12 = evolution.slice(-13)
  let last12MonthsReturn = null
  let last12MonthsReason = null
  if (last12.length < 2) {
    last12MonthsReason = 'Histórico insuficiente.'
  } else if (last12.some(item => item.estimatedValue)) {
    last12MonthsReason = 'Sem histórico de preços em todos os meses; rentabilidade de 12 meses indisponível.'
  } else {
    let factor = 1
    for (let index = 1; index < last12.length; index += 1) {
      const previous = last12[index - 1]
      const current = last12[index]
      const flow = current.contribution
      const base = previous.value + flow / 2
      if (base <= 0) { factor = 1; last12MonthsReason = 'Base de cálculo insuficiente.'; break }
      factor *= 1 + ((current.value - previous.value - flow) / base)
    }
    last12MonthsReturn = last12MonthsReason ? null : round((factor - 1) * 100, 2)
  }

  const allocationMap = new Map(ASSET_CLASSES.map(assetClass => [
    assetClass,
    { assetClass, value: 0, targetPercent: targetMap.get(assetClass) ?? 0 }
  ]))
  for (const position of valued) {
    const entry = allocationMap.get(position.assetClass) ?? allocationMap.get('Outros')
    entry.value += position.currentValue
  }
  const allocationTotal = [...allocationMap.values()].reduce((sum, item) => sum + item.value, 0)
  const allocation = [...allocationMap.values()].map(item => {
    const currentPercent = allocationTotal > 0 ? round((item.value / allocationTotal) * 100, 2) : 0
    const difference = round(currentPercent - item.targetPercent, 2)
    return {
      ...item,
      value: round(item.value),
      currentPercent,
      difference,
      status: difference > 5 ? 'above' : difference < -5 ? 'below' : 'ok'
    }
  })

  const positionsWithShare = positions.map(position => ({
    ...position,
    share: position.currentValue !== null && allocationTotal > 0
      ? round((position.currentValue / allocationTotal) * 100, 2)
      : 0
  }))

  const benchmarkDefinitions = [
    { key: 'cdi', label: 'CDI' },
    { key: 'ipca', label: 'IPCA' },
    { key: 'ibovespa', label: 'Ibovespa' },
    { key: 'ifix', label: 'IFIX' }
  ]
  const benchmarks = benchmarkDefinitions.map(definition => {
    const history = benchmarkHistory
      .filter(item => item.benchmark === definition.key)
      .map(item => ({ date: formatDateOnly(item.date), value: Number(item.value) }))
      .filter(item => item.value > 0)
      .sort((a, b) => a.date.localeCompare(b.date))
      .filter(item => !firstFlow || item.date >= firstFlow)

    if (!firstFlow || history.length < 2) {
      return {
        ...definition,
        available: false,
        returnPercent: null,
        annualizedPercent: null,
        reason: 'Sem histórico suficiente para o período.'
      }
    }

    const first = history[0]
    const last = history[history.length - 1]
    const variation = last.value / first.value - 1
    const days = daysBetween(first.date, last.date)
    const annualized = annualize(variation, days)

    return {
      ...definition,
      available: true,
      returnPercent: round(variation * 100, 2),
      annualizedPercent: annualized === null ? null : round(annualized * 100, 2),
      from: first.date,
      to: last.date,
      reason: null
    }
  })

  const ipca = benchmarks.find(item => item.key === 'ipca')
  const realReturnPercent = xirrValue !== null && ipca?.available
    ? round(((1 + xirrValue) / (1 + ipca.returnPercent / 100) - 1) * 100, 2)
    : null

  const monthlyIncomes = new Map()
  for (const income of incomes.filter(item => item.status === 'received')) {
    const key = monthKey(formatDateOnly(income.paymentDate))
    const entry = monthlyIncomes.get(key) ?? { month: key, total: 0, count: 0 }
    entry.total = round(entry.total + Number(income.netAmount))
    entry.count += 1
    monthlyIncomes.set(key, entry)
  }

  const byAssetIncomes = new Map()
  for (const income of incomes.filter(item => item.status === 'received')) {
    const entry = byAssetIncomes.get(income.investmentId) ?? { investmentId: income.investmentId, total: 0, count: 0 }
    entry.total = round(entry.total + Number(income.netAmount))
    entry.count += 1
    byAssetIncomes.set(income.investmentId, entry)
  }

  const warnings = []
  for (const position of positions) {
    if (position.currentValue !== null && position.valueSource === 'cost') {
      warnings.push(`${position.name}: sem cotação; usando o custo como valor.`)
    }
    for (const warning of position.warnings) warnings.push(`${position.name}: ${warning}`)
  }
  if (cdiLevels.length === 0) {
    warnings.push('Sem histórico do CDI; renda fixa usa o custo como valor.')
  }

  return {
    referenceDate: today,
    summary: {
      currentValue: totalCurrentValue,
      invested: totalInvested,
      netInvested: totalNetInvested,
      capitalGain,
      realized,
      unrealized,
      incomeReceived,
      incomePending,
      totalReturn,
      returnPercent,
      xirrPercent: xirrValue === null ? null : round(xirrValue * 100, 2),
      xirrPeriodDays: periodDays,
      last12MonthsReturn,
      last12MonthsReason,
      realReturnPercent
    },
    positions: positionsWithShare,
    allocation,
    evolution,
    benchmarks,
    incomes: {
      received: incomeReceived,
      pending: incomePending,
      monthly: [...monthlyIncomes.values()].sort((a, b) => a.month.localeCompare(b.month)),
      byAsset: [...byAssetIncomes.values()],
      upcoming: incomes
        .filter(income => income.status === 'pending')
        .map(income => ({
          id: income.id,
          investmentId: income.investmentId,
          type: income.type,
          paymentDate: formatDateOnly(income.paymentDate),
          netAmount: Number(income.netAmount)
        }))
        .sort((a, b) => a.paymentDate.localeCompare(b.paymentDate))
    },
    diagnostics: { warnings }
  }
}

/**
 * Entradas de capital por mês para o card "Investimentos do mês":
 * compras e aportes do módulo (líquidos de custos) + movimentações genéricas
 * do tipo investimento que NÃO estejam vinculadas a uma operação (evita dupla
 * contagem). Vendas, resgates, proventos e posições iniciais não entram.
 */
export async function getMonthlyInvestmentTotals(actor, { client = prisma } = {}) {
  assertActor(actor)
  const operations = await client.investmentTransaction.findMany({
    where: parentOwnerWhere(actor, 'investment', { type: { in: ['buy', 'contribution'] } }),
    select: { date: true, netAmount: true }
  })
  const linkedTransactions = await client.investmentTransaction.findMany({
    where: parentOwnerWhere(actor, 'investment', { transactionId: { not: null } }),
    select: { transactionId: true }
  })
  const linkedIds = new Set(
    linkedTransactions.map(item => item.transactionId).filter(Boolean)
  )
  const genericTransactions = await client.transaction.findMany({
    where: ownerWhere(actor, { type: 'investment' }),
    select: { id: true, date: true, amount: true }
  })

  const totals = new Map()
  const add = (date, amount) => {
    const key = monthKey(formatDateOnly(date))
    totals.set(key, (totals.get(key) ?? 0) + Number(amount))
  }

  for (const operation of operations) add(operation.date, operation.netAmount)
  for (const transaction of genericTransactions) {
    if (!linkedIds.has(transaction.id)) add(transaction.date, transaction.amount)
  }

  return Object.fromEntries(
    [...totals.entries()]
      .map(([month, total]) => [month, round(total)])
      .sort((a, b) => a[0].localeCompare(b[0]))
  )
}

/**
 * Visão simplificada usada pela interface: patrimônio, líquido investido,
 * resultado nominal, aportes do mês, distribuição, evolução e posições.
 */
export async function getInvestmentOverview(actor, options = {}) {
  const portfolio = await getPortfolio(actor, options)
  const monthlyTotals = await getMonthlyInvestmentTotals(actor, options)
  const referenceDate = portfolio.referenceDate
  const currentMonth = monthKey(referenceDate)
  const currentValue = portfolio.summary.currentValue
  const netInvested = portfolio.summary.netInvested

  return {
    referenceDate,
    currentMonth,
    summary: {
      currentValue,
      netInvested,
      nominalResult: currentValue === null ? null : round(currentValue - netInvested),
      monthlyInvestments: monthlyTotals[currentMonth] ?? 0,
      monthlyTotals
    },
    positions: portfolio.positions.map(position => ({
      id: position.id,
      name: position.name,
      ticker: position.ticker,
      type: position.type,
      assetClass: position.assetClass,
      institution: position.institution,
      notes: position.notes,
      cdiPercent: position.cdiPercent,
      fixedIncomeType: position.fixedIncomeType,
      indexer: position.indexer,
      rate: position.rate,
      remuneration: position.remuneration,
      liquidity: position.liquidity,
      maturityDate: position.maturityDate,
      quantity: position.quantity,
      averagePrice: position.averagePrice,
      currentPrice: position.currentPrice,
      manualPrice: position.manualPrice,
      currentPriceAt: position.currentPriceAt,
      marketPrice: position.marketPrice,
      lastQuoteAt: position.marketPriceAt
        ? formatDateOnly(position.marketPriceAt)
        : null,
      currentValue: position.currentValue,
      valueSource: position.valueSource,
      netInvested: position.netInvested,
      nominalResult: position.currentValue === null
        ? null
        : round(position.currentValue - position.netInvested),
      share: position.share
    })),
    distribution: portfolio.allocation
      .filter(item => item.value > 0)
      .map(item => ({
        assetClass: item.assetClass,
        value: item.value,
        percent: item.currentPercent
      })),
    evolution: portfolio.evolution,
    warnings: portfolio.diagnostics.warnings
  }
}

function buildEvolution({ investments, operationsByInvestment, priceLookup, cdiLevels, today }) {
  const allDates = []
  for (const operations of operationsByInvestment.values()) {
    for (const operation of operations) allDates.push(formatDateOnly(operation.date))
  }
  if (allDates.length === 0) return []

  allDates.sort()
  const firstMonth = monthKey(allDates[0])
  const currentMonth = monthKey(today)
  const months = []
  let cursor = firstMonth
  let guard = 0

  while (cursor <= currentMonth && guard < 120) {
    months.push(cursor)
    cursor = addMonth(cursor, 1)
    guard += 1
  }

  return months.map(month => {
    const end = month === currentMonth ? today : monthEnd(month)
    let invested = 0
    let value = 0
    let estimatedValue = false
    let contribution = 0

    for (const investment of investments) {
      const operations = operationsByInvestment.get(investment.id) ?? []
      const replay = replayOperations(operations, { until: end })
      invested += replay.cost

      const monthOperations = operations.filter(operation => {
        const date = formatDateOnly(operation.date)
        return monthKey(date) === month
      })
      contribution += monthOperations.reduce((sum, operation) => {
        const net = Number(operation.netAmount)
        if (['buy', 'contribution', 'initial_position'].includes(operation.type)) return sum + net
        if (['sell', 'redemption'].includes(operation.type)) return sum - net
        return sum
      }, 0)

      if (replay.quantity <= 0 && replay.cost <= 0) continue

      const priceItem = priceAt(priceLookup.get(investment.id), end)
      const price = priceItem?.price ??
        (month === currentMonth
          ? toNumber(investment.marketPrice) ?? toNumber(investment.currentPrice)
          : null)

      const automaticEstimate = month === currentMonth
        ? automaticFixedIncomeValue(investment, operations, replay, cdiLevels, end)
        : null

      if (automaticEstimate) {
        value += automaticEstimate.value ?? 0
      } else if (replay.quantity > 0 && price !== null) {
        value += replay.quantity * price
      } else if (resolveAssetClass(investment) === 'Renda fixa' && cdiLevels.length > 0) {
        const parcels = operations
          .filter(operation => ['buy', 'contribution', 'initial_position'].includes(operation.type))
          .map(operation => ({ date: formatDateOnly(operation.date), amount: Number(operation.netAmount) }))
          .filter(parcel => parcel.amount > 0 && parcel.date <= end)
        const estimate = estimateFixedIncomeValue(
          parcels,
          replay.cost,
          cdiLevels,
          toNumber(investment.cdiPercent) ?? 1,
          end
        )
        value += estimate.value ?? 0
        if (estimate.source !== 'cdi_estimate') estimatedValue = true
      } else {
        value += replay.cost
        if (replay.cost > 0) estimatedValue = true
      }
    }

    return {
      month,
      invested: round(invested),
      value: round(value),
      capitalGain: round(value - invested),
      contribution: round(contribution),
      estimatedValue
    }
  })
}
