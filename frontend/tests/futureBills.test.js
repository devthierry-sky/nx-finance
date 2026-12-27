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
