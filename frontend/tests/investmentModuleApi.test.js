import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { installFetchMock } from './helpers/mockApi.js'

const { dataService } = await import('../src/services/dataService.js')

let calls
let handler

beforeEach(() => {
  handler = () => []
  calls = installFetchMock(call => handler(call))
})

test('portfólio e operações usam as rotas do módulo', async () => {
  handler = call => {
    if (call.url.endsWith('/investments/portfolio')) return { summary: {}, positions: [] }
    if (call.url.endsWith('/investments/transactions')) return [{ id: 'op-1' }]
    return { id: 'op-1', netAmount: 10 }
  }

  assert.deepEqual(await dataService.investments.getPortfolio(), { summary: {}, positions: [] })
  assert.deepEqual(await dataService.investmentTransactions.getAll(), [{ id: 'op-1' }])

  await dataService.investmentTransactions.create('inv-1', {
    type: 'buy', date: '2026-12-01', quantity: 1, unitPrice: 10
  })
  await dataService.investmentTransactions.update('inv-1', 'op-1', {
    type: 'buy', date: '2026-12-02', quantity: 2, unitPrice: 10
  })
  await dataService.investmentTransactions.delete('inv-1', 'op-1')

  const post = calls.find(call => call.method === 'POST')
  assert.ok(post.url.endsWith('/investments/inv-1/transactions'))
  assert.equal(post.body.type, 'buy')

  const put = calls.find(call => call.method === 'PUT' && call.url.includes('/transactions/'))
  assert.ok(put.url.endsWith('/investments/inv-1/transactions/op-1'))

  const del = calls.find(call => call.method === 'DELETE')
  assert.ok(del.url.endsWith('/investments/inv-1/transactions/op-1'))
})

test('proventos: filtros viram query string e sync/CRUD usam as rotas corretas', async () => {
  handler = call => {
    if (call.url.includes('/investment-incomes')) return [{ id: 'inc-1', netAmount: 5 }]
    if (call.url.endsWith('/sync')) return { available: true, imported: 1, skipped: 0 }
    return { id: 'inc-1', netAmount: 5 }
  }

  await dataService.investmentIncomes.getAll({ status: 'received', year: 2026, type: 'all' })
  await dataService.investmentIncomes.create('inv-1', { type: 'dividend', paymentDate: '2026-12-10', grossAmount: 5 })
  await dataService.investmentIncomes.update('inv-1', 'inc-1', { type: 'jcp', paymentDate: '2026-12-10', grossAmount: 5 })
  await dataService.investmentIncomes.delete('inv-1', 'inc-1')
  await dataService.investmentIncomes.sync('inv-1')

  const list = calls.find(call => call.method === 'GET' && call.url.includes('/investment-incomes?'))
  assert.ok(list.url.includes('status=received'))
  assert.ok(list.url.includes('year=2026'))
  assert.ok(!list.url.includes('type=all'))

  const sync = calls.find(call => call.url.endsWith('/investments/inv-1/incomes/sync'))
  assert.equal(sync.method, 'POST')
})

test('investimentos do mês usam a rota agregada do backend', async () => {
  handler = call => call.url.endsWith('/investments/monthly-contributions')
    ? { totals: { '2026-12': 1100 } }
    : {}

  const totals = await dataService.investments.getMonthlyContributions()

  assert.deepEqual(totals, { '2026-12': 1100 })
  assert.ok(calls[0].url.endsWith('/investments/monthly-contributions'))
})

test('alocação ideal, cotações, histórico e benchmarks', async () => {
  handler = call => {
    if (call.url.endsWith('/investment-allocation-targets')) {
      return [{ assetClass: 'Ações', targetPercent: 20 }]
    }
    if (call.url.includes('/quotes/refresh')) return { updated: [], failed: [] }
    if (call.url.includes('/quotes/PETR4')) return { ticker: 'PETR4', price: 38.5 }
    if (call.url.includes('/price-history/refresh')) return { inserted: 2 }
    if (call.url.includes('/price-history')) return [{ id: 'p1', price: 38.5 }]
    if (call.url.includes('/benchmarks/refresh')) return [{ benchmark: 'cdi', available: true }]
    if (call.url.includes('/benchmarks')) return [{ benchmark: 'cdi', value: 1000 }]
    return []
  }

  await dataService.investmentAllocation.getTargets()
  await dataService.investmentAllocation.setTargets([{ assetClass: 'Ações', targetPercent: 20 }])
  await dataService.marketData.refreshQuotes()
  await dataService.marketData.getQuote('PETR4')
  await dataService.marketData.syncPriceHistory('inv-1')
  await dataService.marketData.getPriceHistory('inv-1')
  await dataService.marketData.refreshBenchmarks({ benchmarks: ['cdi'] })
  await dataService.marketData.getBenchmarks({ from: '2026-01-01' })

  assert.ok(calls.some(call => call.url.endsWith('/investment-allocation-targets') && call.method === 'PUT'))
  assert.ok(calls.some(call => call.url.endsWith('/market-data/quotes/refresh') && call.method === 'POST'))
  assert.ok(calls.some(call => call.url.endsWith('/market-data/quotes/PETR4')))
  assert.ok(calls.some(call => call.url.endsWith('/market-data/investments/inv-1/price-history/refresh')))
  assert.ok(calls.some(call => call.url.endsWith('/market-data/benchmarks?from=2026-01-01')))
})
