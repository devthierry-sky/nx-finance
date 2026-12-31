import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { installFetchMock } from './helpers/mockApi.js'

const { dataService } = await import('../src/services/dataService.js')

let calls

beforeEach(() => {
  calls = installFetchMock(call => {
    if (call.method === 'POST' && call.url.endsWith('/transactions/installments')) {
      return call.body.transactions.map((transaction, index) => ({ id: `tx-${index + 1}`, ...transaction }))
    }
    return []
  })
})

test('envia o parcelamento inteiro em uma requisição com a data final', async () => {
  const result = await dataService.transactions.createInstallments([
    { description: 'Celular (1/2)', amount: 68, type: 'expense', date: '2027-01-25', endDate: '2027-02-25' },
    { description: 'Celular (2/2)', amount: 68, type: 'expense', date: '2027-02-25', endDate: '2027-02-25' }
  ])

  assert.equal(calls.length, 1)
  assert.equal(calls[0].method, 'POST')
  assert.ok(calls[0].url.endsWith('/transactions/installments'))
  assert.equal(calls[0].body.transactions.length, 2)
  assert.equal(calls[0].body.transactions[1].endDate, '2027-02-25')
  assert.deepEqual(result.map(transaction => transaction.id), ['tx-1', 'tx-2'])
})
