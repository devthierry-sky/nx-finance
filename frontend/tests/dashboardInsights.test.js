import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildDashboardInsights } from '../src/services/dashboardInsights.js'

const money = value => `R$ ${Number(value).toFixed(2).replace('.', ',')}`
const today = new Date(2026, 11, 24)

function baseInput(overrides = {}) {
  return {
    monthlyIncome: 5000,
    monthlyBalance: 1000,
    monthlyExpenses: [],
    previousMonthExpenses: [],
    categories: [],
    budgetProgress: [],
    upcomingBills: [],
    selectedMonth: '2026-12',
    today,
    formatMoney: money,
    ...overrides
  }
}

test('gera insights de orçamento ordenados por percentual e prioriza perigo', () => {
  const insights = buildDashboardInsights(baseInput({
    monthlyIncome: 0,
    monthlyBalance: 0,
    budgetProgress: [
      { id: 'b1', categoryName: 'Lazer', categoryId: 'c1', percentage: 85, spent: 850, limit: 1000 },
      { id: 'b2', categoryName: 'Moradia', categoryId: 'c2', percentage: 120, spent: 1200, limit: 1000 },
      { id: 'b3', categoryName: 'Saúde', categoryId: 'c3', percentage: 40, spent: 400, limit: 1000 }
    ]
  }))

  assert.equal(insights.length, 2)
  assert.equal(insights[0].kind, 'budget')
  assert.equal(insights[0].tone, 'danger')
  assert.match(insights[0].title, /Moradia/)
  assert.match(insights[0].detail, /120%/)
  assert.deepEqual(insights[0].action, { page: 'budgets' })
  assert.equal(insights[1].tone, 'warning')
  assert.match(insights[1].title, /Lazer/)
  assert.deepEqual(insights[1].action, { page: 'budgets' })
})

test('insight de conta recorrente só aparece no mês atual e prioriza atrasadas', () => {
  const upcomingBills = [
    { id: 'o1', description: 'Internet', dueDate: '2026-12-30', status: 'pending', amount: 120 },
    { id: 'o2', description: 'Aluguel', dueDate: '2026-12-20', status: 'pending', amount: 1500 },
    { id: 'o3', description: 'Paga', dueDate: '2026-12-24', status: 'paid', amount: 50 },
    { id: 'o4', description: 'Distante', dueDate: '2027-01-10', status: 'pending', amount: 80 }
  ]

  const current = buildDashboardInsights(baseInput({
    monthlyIncome: 0,
    monthlyBalance: 0,
    upcomingBills
  }))

  assert.equal(current.length, 2)
  assert.equal(current[0].kind, 'bill')
  assert.equal(current[0].tone, 'danger')
  assert.match(current[0].title, /Aluguel/)
  assert.deepEqual(current[0].action, { page: 'recurring-bills' })
  assert.equal(current[1].tone, 'warning')
  assert.match(current[1].title, /Internet/)

  const past = buildDashboardInsights(baseInput({
    monthlyIncome: 0,
    monthlyBalance: 0,
    selectedMonth: '2026-11',
    upcomingBills
  }))

  assert.equal(past.some(item => item.kind === 'bill'), false)
})

test('destaca maior alta de categoria e usa maior queda quando não há alta', () => {
  const monthlyExpenses = [
    { id: 'c1', name: 'Mercado', total: 700 },
    { id: 'c2', name: 'Transporte', total: 300 }
  ]
  const previousMonthExpenses = [
    { id: 'c1', name: 'Mercado', total: 500 },
    { id: 'c2', name: 'Transporte', total: 600 }
  ]

  const increase = buildDashboardInsights(baseInput({
    monthlyBalance: 4000,
    monthlyExpenses,
    previousMonthExpenses
  }))
  const increased = increase.find(item => item.kind === 'category')
  assert.equal(increased.tone, 'warning')
  assert.match(increased.title, /Mercado/)
  assert.deepEqual(increased.action, {
    page: 'transactions',
    filters: { type: 'expense', categoryId: 'c1', monthYear: '2026-12' }
  })

  const decrease = buildDashboardInsights(baseInput({
    monthlyBalance: 4000,
    monthlyExpenses: [
      { id: 'c1', name: 'Mercado', total: 400 },
      { id: 'c2', name: 'Transporte', total: 200 }
    ],
    previousMonthExpenses
  }))
  const decreased = decrease.find(item => item.kind === 'category')
  assert.equal(decreased.tone, 'positive')
  assert.match(decreased.title, /Transporte/)
  assert.deepEqual(decreased.action, {
    page: 'transactions',
    filters: { type: 'expense', categoryId: 'c2', monthYear: '2026-12' }
  })
})

test('ignora categoria sem base anterior ou com valor atual zerado', () => {
  const insights = buildDashboardInsights(baseInput({
    monthlyIncome: 0,
    monthlyBalance: 0,
    monthlyExpenses: [
      { id: 'c1', name: 'Nova', total: 500 },
      { id: 'c2', name: 'Zerada', total: 0 }
    ],
    previousMonthExpenses: [
      { id: 'c1', name: 'Nova', total: 0 },
      { id: 'c2', name: 'Zerada', total: 300 }
    ]
  }))

  assert.equal(insights.some(item => item.kind === 'category'), false)
})

test('gera insight de poupança conforme renda, saldo e percentual', () => {
  const deficit = buildDashboardInsights(baseInput({ monthlyIncome: 3000, monthlyBalance: -500 }))
  assert.equal(deficit.length, 1)
  assert.equal(deficit[0].kind, 'savings')
  assert.equal(deficit[0].tone, 'danger')
  assert.match(deficit[0].detail, /R\$ 500,00/)

  const healthy = buildDashboardInsights(baseInput({ monthlyIncome: 5000, monthlyBalance: 1250 }))
  assert.equal(healthy[0].tone, 'positive')
  assert.match(healthy[0].detail, /25%/)

  const low = buildDashboardInsights(baseInput({ monthlyIncome: 5000, monthlyBalance: 500 }))
  assert.equal(low[0].tone, 'info')
  assert.match(low[0].detail, /10%/)

  const noIncome = buildDashboardInsights(baseInput({
    monthlyIncome: 0,
    monthlyBalance: 0,
    monthlyExpenses: [{ id: 'c1', name: 'Mercado', total: 100 }],
    previousMonthExpenses: [{ id: 'c1', name: 'Mercado', total: 50 }]
  }))
  assert.equal(noIncome.some(item => item.kind === 'savings'), false)
})

test('limita a quatro insights priorizando tons mais graves e aceita dados vazios', () => {
  const insights = buildDashboardInsights(baseInput({
    monthlyIncome: 5000,
    monthlyBalance: 2000,
    budgetProgress: [
      { id: 'b1', categoryName: 'A', percentage: 90, spent: 90, limit: 100 },
      { id: 'b2', categoryName: 'B', percentage: 110, spent: 110, limit: 100 }
    ],
    upcomingBills: [
      { id: 'o1', description: 'C1', dueDate: '2026-12-25', status: 'pending', amount: 10 },
      { id: 'o2', description: 'C2', dueDate: '2026-12-20', status: 'pending', amount: 10 }
    ]
  }))

  assert.equal(insights.length, 4)
  assert.equal(insights[0].tone, 'danger')
  assert.equal(insights[1].tone, 'danger')
  assert.deepEqual(insights.map(item => item.kind), ['budget', 'bill', 'budget', 'bill'])
  assert.equal(new Set(insights.map(item => item.id)).size, insights.length)
  assert.deepEqual(buildDashboardInsights({}), [])
})
