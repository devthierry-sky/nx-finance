import { test } from 'node:test'
import assert from 'node:assert/strict'
import { getFutureMonthsForecast } from '../src/services/futureBills.js'

test('getFutureMonthsForecast agrupa despesas agendadas e contas recorrentes pendentes por mês', () => {
  const categories = [
    { id: 'c1', name: 'Cartão', color: '#3b82f6' },
    { id: 'c2', name: 'Moradia', color: '#f85149' }
  ]
  const transactions = [
    { id: 't1', type: 'expense', description: 'Auto escola (1/3)', amount: 85, date: '2026-12-03', categoryId: 'c1' },
    { id: 't2', type: 'expense', description: 'Auto escola (2/3)', amount: 85, date: '2027-01-03', categoryId: 'c1' },
    { id: 't3', type: 'income', description: 'Salário', amount: 3000, date: '2027-01-05', categoryId: 'c1' }
  ]
  const recurringBills = [
    {
      id: 'b1',
      description: 'Internet',
      amount: 100,
      amountMode: 'fixed',
      categoryId: 'c2',
      dueDay: 10,
      frequency: 'monthly',
      startDate: '2026-12-10',
      paidOccurrences: []
    }
  ]

  const forecast = getFutureMonthsForecast(transactions, recurringBills, categories, '2026-12', 3)

  assert.deepEqual(forecast.map(m => m.month), ['2026-12', '2027-01', '2027-02'])
  assert.equal(forecast[0].total, 185)
  assert.equal(forecast[0].items.length, 2)
  assert.equal(forecast[0].items[0].date, '2026-12-10')
  assert.equal(forecast[0].items[1].date, '2026-12-03')
  assert.equal(forecast[1].total, 185)
  assert.equal(forecast[2].total, 100)
  assert.equal(forecast[2].items[0].categoryName, 'Moradia')
})

test('fatura compras do cartão no mês de vencimento usando fechamento e vencimento', () => {
  const transactions = [
    { id: 'card-1', type: 'expense', description: 'Compra antes do fechamento', amount: 90, date: '2027-01-26', creditCardId: 'cc-1' },
    { id: 'card-2', type: 'expense', description: 'Compra antes do fechamento', amount: 40, date: '2027-02-20', creditCardId: 'cc-1' }
  ]
  const cards = [{ id: 'cc-1', name: 'Visa', closingDay: 27, dueDay: 5 }]
  const forecast = getFutureMonthsForecast(transactions, [], [], '2027-01', 3, cards)

  assert.equal(forecast[0].scheduledTotal, 0)
  assert.equal(forecast[1].scheduledTotal, 90)
  assert.equal(forecast[1].items[0].date, '2027-02-05')
  assert.equal(forecast[2].scheduledTotal, 40)
  assert.equal(forecast[2].items[0].date, '2027-03-05')
})

test('keeps scheduled income visible when there are no forecast expenses', () => {
  const forecast = getFutureMonthsForecast([
    { id: 'income-1', type: 'income', description: 'Salary', amount: 3200, date: '2027-01-05' }
  ], [], [], '2027-01', 1)

  assert.equal(forecast[0].total, 0)
  assert.equal(forecast[0].incomeTotal, 3200)
  assert.equal(forecast[0].projectedBalance, 3200)
  assert.equal(forecast[0].items.length, 1)
  assert.equal(forecast[0].items[0].source, 'income')
})
