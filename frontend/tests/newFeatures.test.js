import test from 'node:test'
import assert from 'node:assert/strict'
import { calculateBudgetForecast, buildBudgetForecasts } from '../src/services/budgetForecast.js'
import { calculatePortfolioRebalance } from '../src/services/portfolioRebalance.js'
import { buildCashFlowProjection } from '../src/services/cashFlowProjection.js'
import {
  suggestCategoryForDescription,
  detectStatementDuplicates,
  prepareStatementPreview
} from '../src/services/statementImport.js'
import {
  simulateCompoundInterest,
  simulateEmergencyFund,
  simulateEarlyDebtPayoff
} from '../src/services/financialSimulators.js'
import { buildMonthlyClosingReport } from '../src/services/monthlyClosingReport.js'
import {
  enqueueOfflineDraft,
  listOfflineDrafts,
  flushOfflineDrafts
} from '../src/services/offlineDraftQueue.js'

function createMemoryStorage() {
  const map = new Map()
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k)
  }
}

test('budgetForecast calculates projected spend and exhaust day', () => {
  const forecast = calculateBudgetForecast({
    monthYear: '2026-11',
    limit: 1000,
    spent: 600,
    currentDay: 15
  })
  assert.equal(forecast.daysInMonth, 30)
  assert.equal(forecast.projectedSpent, 1200)
  assert.equal(forecast.estimatedExhaustDay, 25)
  assert.equal(forecast.riskLevel, 'critical')

  const ordered = buildBudgetForecasts(
    [{ id: 'b1', categoryId: 'c1', limit: 1000 }, { id: 'b2', categoryId: 'c2', limit: 500 }],
    { c1: 200, c2: 600 },
    '2026-11',
    15
  )
  assert.equal(ordered[0].budgetId, 'b2')
  assert.equal(ordered[0].riskLevel, 'exceeded')
})

test('portfolioRebalance allocates contribution to underweight classes without selling', () => {
  const result = calculatePortfolioRebalance({
    positions: [
      { assetClass: 'acoes', currentValue: 5000 },
      { assetClass: 'renda_fixa', currentValue: 5000 }
    ],
    targets: [
      { assetClass: 'acoes', targetPercent: 70 },
      { assetClass: 'renda_fixa', targetPercent: 30 }
    ],
    contributionAmount: 2000
  })
  const acoes = result.suggestions.find((s) => s.assetClass === 'acoes')
  const rf = result.suggestions.find((s) => s.assetClass === 'renda_fixa')
  assert.equal(result.projectedTotal, 12000)
  assert.equal(acoes.suggestedAmount, 2000)
  assert.equal(rf.suggestedAmount, 0)
})

test('cashFlowProjection computes 30/60/90 day checkpoints and negative balance alert', () => {
  const projection = buildCashFlowProjection({
    currentBalance: 1000,
    startDate: '2026-12-01',
    horizonDays: 90,
    events: [
      { date: '2026-12-10', amount: 1200, type: 'expense', label: 'Fatura' },
      { date: '2026-12-15', amount: 3000, type: 'income', label: 'Salario' }
    ]
  })
  assert.equal(projection.willGoNegative, true)
  assert.equal(projection.firstNegativeDate, '2026-12-10')
  assert.equal(projection.checkpoints.day30, 2800)
  assert.equal(projection.checkpoints.day60, 2800)
  assert.equal(projection.checkpoints.day90, 2800)
})

test('statementImport suggests categories and detects duplicates', () => {
  const rules = [{ keyword: 'uber', categoryId: 'transport' }]
  assert.equal(suggestCategoryForDescription('UBER *TRIP SAO PAULO', rules), 'transport')

  const rows = [
    { date: '2026-12-05', description: 'Uber Trip', amount: -32.5 },
    { date: '2026-12-06', description: 'Padaria Central', amount: -18 }
  ]
  const existing = [{ date: '2026-12-05', description: 'Uber Trip', amount: 32.5 }]
  const dupes = detectStatementDuplicates(rows, existing)
  assert.equal(dupes[0].isDuplicate, true)
  assert.equal(dupes[0].duplicateReason, 'exact')
  assert.equal(dupes[1].isDuplicate, false)

  const preview = prepareStatementPreview(rows, { existingTransactions: existing, rules })
  assert.equal(preview[0].suggestedCategoryId, 'transport')
})

test('financialSimulators compute compound interest, emergency fund, and debt payoff', () => {
  const compound = simulateCompoundInterest({
    initialAmount: 10000,
    monthlyContribution: 500,
    annualRatePercent: 12,
    years: 5
  })
  assert.ok(compound.finalBalance > compound.totalContributed)
  assert.equal(compound.yearly.length, 5)

  const reserve = simulateEmergencyFund({
    currentReserve: 12000,
    monthlyExpenses: 3000,
    targetMonths: 6
  })
  assert.equal(reserve.coveredMonths, 4)
  assert.equal(reserve.missingAmount, 6000)

  const payoff = simulateEarlyDebtPayoff({
    principal: 10000,
    monthlyRatePercent: 2,
    monthlyPayment: 500,
    extraPayment: 200
  })
  assert.ok(payoff.monthsSaved > 0)
  assert.ok(payoff.interestSaved > 0)
})

test('monthlyClosingReport summarizes income, savings rate, and top categories', () => {
  const report = buildMonthlyClosingReport({
    monthYear: '2026-12',
    transactions: [
      { type: 'income', amount: 5000 },
      { type: 'expense', amount: 1500, categoryId: 'food' },
      { type: 'expense', amount: 1000, categoryId: 'rent' },
      { type: 'investment', amount: 1000 }
    ],
    categoryNames: { food: 'Alimentacao', rent: 'Moradia' },
    sixMonthAvgExpense: 2000,
    cashBalance: 3000,
    investmentsTotal: 20000
  })
  assert.equal(report.savingsRate, 50)
  assert.equal(report.topCategories[0].name, 'Alimentacao')
  assert.equal(report.expenseVsSixMonthAvgPercent, 25)
  assert.equal(report.netWorth, 23000)
})

test('offlineDraftQueue persists and flushes drafts', async () => {
  const storage = createMemoryStorage()
  enqueueOfflineDraft({ description: 'Cafe', amount: 12 }, storage)
  enqueueOfflineDraft({ description: 'Almoco', amount: 35 }, storage)
  assert.equal(listOfflineDrafts(storage).length, 2)

  const sent = []
  const result = await flushOfflineDrafts(async (payload) => {
    sent.push(payload.description)
  }, storage)
  assert.equal(result.syncedCount, 2)
  assert.equal(result.failedCount, 0)
  assert.equal(listOfflineDrafts(storage).length, 0)
  assert.deepEqual(sent, ['Cafe', 'Almoco'])
})

test('portfolioRebalance preserves exact cents across rounding with trailing zero-deficit class', () => {
  const result = calculatePortfolioRebalance({
    positions: [
      { assetClass: 'a', currentValue: 0 },
      { assetClass: 'b', currentValue: 0 },
      { assetClass: 'c', currentValue: 0 },
      { assetClass: 'over', currentValue: 1000 }
    ],
    targets: [
      { assetClass: 'a', targetPercent: 33.33 },
      { assetClass: 'b', targetPercent: 33.33 },
      { assetClass: 'c', targetPercent: 33.34 },
      { assetClass: 'over', targetPercent: 0 }
    ],
    contributionAmount: 100
  })
  const sumCents = result.suggestions.reduce((sum, s) => sum + Math.round(s.suggestedAmount * 100), 0)
  assert.equal(sumCents, 10000)
  assert.equal(result.suggestions.find((s) => s.assetClass === 'over').suggestedAmount, 0)
})

test('financialSimulators handles negative amortization safely', () => {
  const payoff = simulateEarlyDebtPayoff({
    principal: 10000,
    monthlyRatePercent: 5,
    monthlyPayment: 400,
    extraPayment: 50
  })
  assert.equal(payoff.base.paidOff, false)
  assert.equal(payoff.accelerated.paidOff, false)
  assert.equal(payoff.monthsSaved, null)
  assert.equal(payoff.interestSaved, null)
})

test('offlineDraftQueue keeps failed drafts in queue for retry', async () => {
  const storage = createMemoryStorage()
  enqueueOfflineDraft({ description: 'OK', amount: 10 }, storage)
  enqueueOfflineDraft({ description: 'FAIL', amount: 20 }, storage)

  const result = await flushOfflineDrafts(async (payload) => {
    if (payload.description === 'FAIL') throw new Error('offline')
  }, storage)
  assert.equal(result.syncedCount, 1)
  assert.equal(result.failedCount, 1)
  const remaining = listOfflineDrafts(storage)
  assert.equal(remaining.length, 1)
  assert.equal(remaining[0].payload.description, 'FAIL')
})
