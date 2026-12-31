import { test } from 'node:test'
import assert from 'node:assert/strict'
import { getCurrentMonthYear } from '../src/utils/formatters.js'
import {
  getComparison,
  getFutureExpensesTrend,
  getMonthTotals,
  getMonthlyTrend,
  getRecentTransactionsForMonth,
  getSavingsRate,
  getTrendTone,
  shiftMonth
} from '../src/services/dashboardSummary.js'

test('shiftMonth navega entre meses e anos', () => {
  assert.equal(shiftMonth('2026-12', 1), '2027-01')
  assert.equal(shiftMonth('2026-01', -1), '2025-12')
  assert.equal(shiftMonth('2026-03', 0), '2026-03')
  assert.equal(shiftMonth('2026-13', 1), getCurrentMonthYear())
  assert.match(shiftMonth('inválido', 1), /^\d{4}-\d{2}$/)
})

test('getMonthTotals soma apenas o mês, em centavos e ignorando investimentos', () => {
  const transactions = [
    { id: '1', type: 'income', amount: 5000, date: '2026-11-05' },
    { id: '2', type: 'expense', amount: 1234.56, date: '2026-11-10' },
    { id: '3', type: 'expense', amount: 0.1, date: '2026-11-11' },
    { id: '4', type: 'expense', amount: 0.2, date: '2026-11-12' },
    { id: '5', type: 'investment', amount: 1000, date: '2026-11-15' },
    { id: '6', type: 'income', amount: 999, date: '2026-12-01' }
  ]

  const totals = getMonthTotals(transactions, '2026-11')

  assert.deepEqual(totals, { income: 5000, expense: 1234.86, cardPayments: 0, balance: 3765.14 })
})

test('getComparison cobre alta, queda, estável e ausência de base', () => {
  assert.deepEqual(getComparison(120, 100, 'Novembro'), {
    direction: 'up',
    changePercent: 20,
    label: '20% vs. Novembro'
  })

  assert.deepEqual(getComparison(80, 100, 'Novembro'), {
    direction: 'down',
    changePercent: -20,
    label: '20% vs. Novembro'
  })

  assert.deepEqual(getComparison(100, 100), {
    direction: 'flat',
    changePercent: 0,
    label: 'Estável vs. mês anterior'
  })

  assert.deepEqual(getComparison(100, 0), {
    direction: 'none',
    changePercent: null,
    label: 'Sem base no mês anterior'
  })

  assert.deepEqual(getComparison(0, 0), {
    direction: 'none',
    changePercent: null,
    label: 'Sem variação'
  })

  assert.equal(getComparison(112.345, 100, 'Outubro').label, '12,3% vs. Outubro')
})

test('getTrendTone considera direção boa por métrica', () => {
  assert.equal(getTrendTone('income', 'up'), 'good')
  assert.equal(getTrendTone('income', 'down'), 'bad')
  assert.equal(getTrendTone('expense', 'down'), 'good')
  assert.equal(getTrendTone('expense', 'up'), 'bad')
  assert.equal(getTrendTone('balance', 'up'), 'good')
  assert.equal(getTrendTone('investment', 'down'), 'bad')
  assert.equal(getTrendTone('expense', 'flat'), 'neutral')
  assert.equal(getTrendTone('income', 'none'), 'neutral')
})

test('getSavingsRate calcula taxa e trata ausência de renda', () => {
  assert.equal(getSavingsRate(5000, 1250), 25)
  assert.equal(getSavingsRate(5000, -500), -10)
  assert.equal(getSavingsRate(0, 100), null)
  assert.equal(getSavingsRate(0, 0), null)
})

test('getMonthlyTrend retorna meses em ordem cronológica terminando no mês escolhido', () => {
  const transactions = [
    { id: '1', type: 'income', amount: 1000, date: '2025-09-10' },
    { id: '2', type: 'expense', amount: 400, date: '2025-09-12' },
    { id: '3', type: 'income', amount: 2000, date: '2026-02-01' },
    { id: '4', type: 'expense', amount: 500, date: '2026-02-03' },
    { id: '5', type: 'expense', amount: 999, date: '2026-03-01' }
  ]

  const trend = getMonthlyTrend(transactions, '2026-02', 6)

  assert.deepEqual(
    trend.map(item => item.month),
    ['2025-09', '2025-10', '2025-11', '2025-12', '2026-01', '2026-02']
  )
  assert.deepEqual(trend[0], { month: '2025-09', income: 1000, expense: 400, cardPayments: 0, balance: 600 })
  assert.deepEqual(trend[trend.length - 1], {
    month: '2026-02',
    income: 2000,
    expense: 500,
    cardPayments: 0,
    balance: 1500
  })
  assert.deepEqual(trend[1], { month: '2025-10', income: 0, expense: 0, cardPayments: 0, balance: 0 })
  assert.equal(trend.length, 6)
})

test('getRecentTransactionsForMonth filtra o mês e ordena com desempate estável', () => {
  const transactions = [
    { id: 'a', date: '2026-11-05', createdAt: '2026-11-05T10:00:00Z' },
    { id: 'b', date: '2026-11-20', createdAt: '2026-11-20T09:00:00Z' },
    { id: 'c', date: '2026-11-20', createdAt: '2026-11-20T12:00:00Z' },
    { id: 'd', date: '2026-11-20', createdAt: '2026-11-20T12:00:00Z' },
    { id: 'e', date: '2026-10-31', createdAt: '2026-10-31T12:00:00Z' }
  ]
  const original = transactions.map(item => item.id)

  const result = getRecentTransactionsForMonth(transactions, '2026-11', 3)

  assert.deepEqual(result.map(item => item.id), ['d', 'c', 'b'])
  assert.deepEqual(transactions.map(item => item.id), original)
  assert.equal(getRecentTransactionsForMonth(transactions, '2026-11').length, 4)
  assert.deepEqual(getRecentTransactionsForMonth(null, '2026-11'), [])
})

test('getFutureExpensesTrend projeta os próximos meses somando despesas agendadas e recorrentes pendentes', () => {
  const transactions = [
    { id: '1', type: 'expense', amount: 250, date: '2026-12-10' },
    { id: '2', type: 'expense', amount: 150, date: '2027-01-15' },
    { id: '3', type: 'income', amount: 3000, date: '2027-01-10' },
    { id: '4', type: 'expense', amount: 100, date: '2027-02-10', recurringBillId: 'bill-1', recurringOccurrenceDate: '2027-02-10' }
  ]
  const recurringBills = [
    {
      id: 'bill-1',
      description: 'Internet',
      amount: 100,
      amountMode: 'fixed',
      dueDay: 10,
      frequency: 'monthly',
      startDate: '2026-12-10',
      paidOccurrences: ['2027-02-10']
    }
  ]

  const forecast = getFutureExpensesTrend(transactions, recurringBills, '2026-12', 3)

  assert.deepEqual(
    forecast.map(item => item.month),
    ['2027-01', '2027-02', '2027-03']
  )
  assert.deepEqual(forecast[0], { month: '2027-01', expense: 250, scheduled: 150, recurring: 100 })
  assert.deepEqual(forecast[1], { month: '2027-02', expense: 100, scheduled: 100, recurring: 0 })
  assert.deepEqual(forecast[2], { month: '2027-03', expense: 100, scheduled: 0, recurring: 100 })
})
