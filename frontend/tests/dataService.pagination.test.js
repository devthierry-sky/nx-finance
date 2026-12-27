import { test } from 'node:test'
import assert from 'node:assert/strict'
import { dataService } from '../src/services/dataService.js'
import { installFetchMock } from './helpers/mockApi.js'

test('transaction range fetches every server page with the requested month bounds', async () => {
  const previousFetch = globalThis.fetch
  const calls = installFetchMock(call => {
    const url = new URL(call.url)
    assert.equal(url.pathname, '/api/transactions')
    assert.equal(url.searchParams.get('fromMonth'), '2026-01')
    assert.equal(url.searchParams.get('toMonth'), '2026-04')
    const page = Number(url.searchParams.get('page'))
    return {
      items: [{ id: `tx-${page}`, amount: '10.25', date: '2026-0' + page + '-10T00:00:00.000Z' }],
      page,
      pageSize: 100,
      total: 101,
      totalPages: 2
    }
  })

  try {
    const transactions = await dataService.transactions.getRange('2026-01', '2026-04')
    assert.equal(calls.length, 2)
    assert.deepEqual(transactions.map(item => item.id), ['tx-1', 'tx-2'])
    assert.equal(transactions[0].amount, 10.25)
  } finally {
    globalThis.fetch = previousFetch
  }
})
