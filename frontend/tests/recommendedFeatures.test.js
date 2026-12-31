import test from 'node:test'
import assert from 'node:assert/strict'
import { calculateGoalVaultProgress } from '../src/services/goalVaults.js'
import { detectInvoiceBank, parseBankInvoiceText } from '../src/services/bankInvoicePresets.js'
import { buildDueDateAlerts, requestAlertPermission } from '../src/services/browserAlerts.js'
import {
  listSavedFilterViews,
  saveFilterView,
  deleteFilterView
} from '../src/services/savedFilterViews.js'
import { compareInvestmentScenarios } from '../src/services/investmentScenarioComparator.js'
import { calculateFinancialHealthScore } from '../src/services/financialHealthScore.js'

function createMemoryStorage() {
  const map = new Map()
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k)
  }
}

test('goalVaults combines manual balance and linked investments with yield', () => {
  const progress = calculateGoalVaultProgress({
    goal: { id: 'g1', targetAmount: 10000, currentAmount: 2000 },
    linkedInvestments: [
      { amount: 3000, investedAmount: 3000, currentValue: 3300 }
    ]
  })
  assert.equal(progress.linkedInvestmentsAmount, 3300)
  assert.equal(progress.linkedInvestmentsYield, 300)
  assert.equal(progress.totalCurrentAmount, 5300)
  assert.equal(progress.remainingAmount, 4700)
  assert.equal(progress.progressPercent, 53)
  assert.equal(progress.isCompleted, false)
})

test('bankInvoicePresets detects Nubank and parses installment purchases', () => {
  const sample = [
    'Nubank Fatura Dezembro',
    '15 DEZ Mercado Livre 03/12 R$ 199,90',
    '18/12 Uber Trip 24,50'
  ].join('\n')

  assert.equal(detectInvoiceBank(sample).id, 'nubank')
  const parsed = parseBankInvoiceText(sample, { year: 2026 })
  assert.equal(parsed.bank.id, 'nubank')
  assert.equal(parsed.items.length, 2)
  assert.equal(parsed.items[0].date, '2026-12-15')
  assert.equal(parsed.items[0].amount, 199.9)
  assert.deepEqual(parsed.items[0].installment, { current: 3, total: 12 })
  assert.equal(parsed.items[1].date, '2026-12-18')
})

test('browserAlerts filters unpaid bills due within horizon', async () => {
  const alerts = buildDueDateAlerts(
    [
      { id: '1', name: 'Luz', dueDate: '2026-12-31', amount: 120, paid: false },
      { id: '2', name: 'Internet', dueDate: '2027-01-01', amount: 100, paid: false },
      { id: '3', name: 'Agua', dueDate: '2027-01-05', amount: 80, paid: false },
      { id: '4', name: 'Gas', dueDate: '2026-12-31', amount: 60, paid: true }
    ],
    { referenceDate: '2026-12-31', withinDays: 1 }
  )
  assert.equal(alerts.length, 2)
  assert.equal(alerts[0].id, '1')
  assert.equal(alerts[1].id, '2')
  assert.equal(await requestAlertPermission(null), 'unsupported')
})

test('savedFilterViews supports save, list, and delete', () => {
  const storage = createMemoryStorage()
  const saved = saveFilterView({ name: 'Trabalho', filters: { category: 'work' } }, storage)
  assert.equal(listSavedFilterViews(storage).length, 1)
  deleteFilterView(saved.id, storage)
  assert.equal(listSavedFilterViews(storage).length, 0)
})

test('investmentScenarioComparator compares savings, CDI, and portfolio', () => {
  const scenarios = compareInvestmentScenarios({
    initialAmount: 10000,
    monthlyContribution: 500,
    horizons: [1, 5, 10]
  })
  assert.equal(scenarios.length, 3)
  for (const row of scenarios) {
    assert.ok(row.portfolio > row.cdi)
    assert.ok(row.cdi > row.savings)
    assert.ok(row.portfolioAdvantageVsSavings > 0)
  }
})

test('financialHealthScore scores all four pillars from 0 to 100', () => {
  const best = calculateFinancialHealthScore({
    savingsRatePercent: 25,
    budgetsWithinLimitRatio: 1,
    emergencyFundMonths: 6,
    debtToIncomePercent: 5
  })
  assert.equal(best.totalScore, 100)
  assert.equal(best.status, 'excellent')

  const low = calculateFinancialHealthScore({
    savingsRatePercent: 0,
    budgetsWithinLimitRatio: 0,
    emergencyFundMonths: 0,
    debtToIncomePercent: 60
  })
  assert.equal(low.totalScore, 0)
  assert.equal(low.status, 'critical')
})
