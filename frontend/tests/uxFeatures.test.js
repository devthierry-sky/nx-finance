import test from 'node:test'
import assert from 'node:assert/strict'
import { parseNaturalLanguageTransaction } from '../src/services/naturalLanguageTransaction.js'
import { extractReceiptFields } from '../src/services/receiptOcrParser.js'
import { detectSubscriptions } from '../src/services/subscriptionDetector.js'
import {
  buildSelfComparisonInsights,
  calculateSafeDailySpend
} from '../src/services/personalInsights.js'
import { calculateOnboardingProgress } from '../src/services/onboardingProgress.js'
import { buildWeeklyDigest } from '../src/services/weeklyDigest.js'
import { buildIrpfAnnualReport } from '../src/services/irpfReport.js'
import { createUndoController } from '../src/services/undoQueue.js'

test('parseNaturalLanguageTransaction extracts amount, date, card, category, and type', () => {
  const result = parseNaturalLanguageTransaction('almoço 42,50 ontem nubank', {
    referenceDate: '2026-12-31',
    cards: [{ id: 'card-1', name: 'Nubank' }],
    categories: [{ id: 'cat-food', name: 'Almoço', type: 'expense' }]
  })
  assert.equal(result.amount, 42.5)
  assert.equal(result.date, '2026-12-30')
  assert.equal(result.type, 'expense')
  assert.equal(result.creditCardId, 'card-1')
  assert.equal(result.categoryId, 'cat-food')

  const separated = parseNaturalLanguageTransaction('violino - R$ 5.040,00 - 3x - 19/11/2026 - Nubank', {
    referenceDate: '2026-12-31',
    cards: [{ id: 'card-1', name: 'Nubank' }]
  })
  assert.equal(separated.description, 'Violino')
  assert.equal(separated.amount, 5040)
  assert.equal(separated.installmentCount, 3)
  assert.equal(separated.date, '2026-11-19')
  assert.equal(separated.creditCardId, 'card-1')

  const income = parseNaturalLanguageTransaction('Recebi salário 5.000,00 hoje', {
    referenceDate: '2026-12-31'
  })
  assert.equal(income.type, 'income')
  assert.equal(income.amount, 5000)
  assert.equal(income.date, '2026-12-31')
})

test('extractReceiptFields parses total, date, and merchant from receipt text', () => {
  const text = [
    'PADARIA CENTRAL LTDA',
    'CNPJ: 12.345.678/0001-99',
    'Data: 18/12/2026',
    'Pao frances 12,00',
    'Cafe 6,50',
    'VALOR TOTAL R$ 18,50'
  ].join('\n')

  const parsed = extractReceiptFields(text)
  assert.equal(parsed.amount, 18.5)
  assert.equal(parsed.date, '2026-12-18')
  assert.equal(parsed.merchant, 'PADARIA CENTRAL LTDA')
})

test('detectSubscriptions groups recurring expenses and flags price increases', () => {
  const result = detectSubscriptions([
    { description: 'Netflix', amount: 39.9, date: '2026-10-10', type: 'expense' },
    { description: 'Netflix', amount: 44.9, date: '2026-11-10', type: 'expense' },
    { description: 'Spotify', amount: 21.9, date: '2026-10-15', type: 'expense' },
    { description: 'Spotify', amount: 21.9, date: '2026-11-15', type: 'expense' },
    { description: 'Cinema avulso', amount: 50, date: '2026-11-20', type: 'expense' }
  ])
  assert.equal(result.count, 2)
  assert.equal(result.priceIncreaseCount, 1)
  assert.equal(result.totalMonthly, 66.8)
  assert.equal(result.totalAnnual, 801.6)
})

test('personalInsights builds self comparison and safe daily spend', () => {
  const insights = buildSelfComparisonInsights({
    currentByCategory: { delivery: 400 },
    previousMonthsAvgByCategory: { delivery: 500 },
    categoryNames: { delivery: 'Delivery' }
  })
  assert.equal(insights.length, 1)
  assert.equal(insights[0].trend, 'saving')
  assert.equal(insights[0].diffPercent, -20)
  assert.equal(insights[0].diffAmount, 100)

  const daily = calculateSafeDailySpend({
    availableBalance: 2000,
    upcomingBills: 1000,
    daysRemaining: 10
  })
  assert.equal(daily.safeDailySpend, 100)
  assert.equal(daily.isDeficit, false)
})

test('onboardingProgress calculates real completion percentage', () => {
  const progress = calculateOnboardingProgress({
    categoriesCount: 1,
    transactionsCount: 3,
    budgetsCount: 0,
    goalsCount: 0
  })
  assert.equal(progress.completedCount, 2)
  assert.equal(progress.progressPercent, 50)
  assert.equal(progress.isComplete, false)
})

test('weeklyDigest summarizes expenses, due bills, and risky budgets', () => {
  const digest = buildWeeklyDigest({
    lastWeekExpenses: 640,
    upcomingBills: [{ name: 'Fatura', daysUntilDue: 4, amount: 900 }],
    budgets: [{ categoryName: 'Lazer', percentUsed: 92 }]
  })
  assert.equal(digest.dueSoonCount, 1)
  assert.equal(digest.riskyBudgetsCount, 1)
  assert.ok(digest.summaryText.includes('640,00'))
})

test('irpfReport consolidates positions and annual income types', () => {
  const report = buildIrpfAnnualReport({
    taxYear: 2026,
    positions: [{ name: 'Petrobras', ticker: 'PETR4', type: 'stock', quantity: 100, amount: 3500 }],
    incomes: [
      { type: 'dividend', paymentDate: '2026-05-10', netAmount: 200, taxes: 0 },
      { type: 'jcp', paymentDate: '2026-08-10', netAmount: 85, taxes: 15 },
      { type: 'fii_yield', paymentDate: '2026-11-15', netAmount: 120, taxes: 0 },
      { type: 'dividend', paymentDate: '2025-12-20', netAmount: 999, taxes: 0 }
    ]
  })
  assert.equal(report.totalCostBasis, 3500)
  assert.equal(report.incomeSummary.dividendsExempt, 200)
  assert.equal(report.incomeSummary.fiiYieldsExempt, 120)
  assert.equal(report.incomeSummary.jcpExclusiveTax, 85)
  assert.equal(report.incomeSummary.totalTaxesWithheld, 15)
  assert.equal(report.incomeSummary.totalNetIncome, 405)
})

test('undoController cancels pending commit when undone', () => {
  const ctrl = createUndoController({ delayMs: 5000 })
  let committed = false
  let undone = false
  ctrl.schedule('tx-1', {
    onCommit: () => { committed = true },
    onUndo: () => { undone = true }
  })
  assert.equal(ctrl.getPendingCount(), 1)
  assert.equal(ctrl.undo('tx-1'), true)
  assert.equal(undone, true)
  assert.equal(committed, false)
  assert.equal(ctrl.getPendingCount(), 0)
})
