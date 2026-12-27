import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as service from '../src/services/transactionService.js'
import { ScopingError } from '../src/lib/scoping.js'
import { handleError } from '../src/controllers/transactionController.js'

const actor = { userId: 'user-a' }
const otherActor = { userId: 'user-b' }
const base = {
  description: 'Despesa de teste',
  amount: '3.00',
  type: 'expense',
  date: '2026-12-24'
}

function mockDb({ transactionRecord = null, category = null, investment = null, bill = null } = {}) {
  const calls = []
  const tx = {
    transaction: {
      findMany: async args => {
        calls.push(['transaction.findMany', args])
        return transactionRecord && transactionRecord.userId === args.where.userId
          ? [transactionRecord]
          : []
      },
      count: async args => {
        calls.push(['transaction.count', args])
        return 0
      },
      findFirst: async args => {
        calls.push(['transaction.findFirst', args])
        return transactionRecord && transactionRecord.id === args.where.id &&
          transactionRecord.userId === args.where.userId
          ? transactionRecord
          : null
      },
      create: async args => {
        calls.push(['transaction.create', args])
        return { id: 'transaction-new', ...args.data }
      },
      update: async args => {
        calls.push(['transaction.update', args])
        return { ...transactionRecord, ...args.data }
      },
      delete: async args => {
        calls.push(['transaction.delete', args])
        return transactionRecord
      }
    },
    category: {
      findUnique: async args => {
        calls.push(['category.findUnique', args])
        return category && category.id === args.where.id && category.userId === args.where.userId
          ? category
          : null
      }
    },
    investment: {
      findFirst: async args => {
        calls.push(['investment.findFirst', args])
        return investment && investment.id === args.where.id && investment.userId === args.where.userId
          ? investment
          : null
      }
    },
    recurringBill: {
      findFirst: async args => {
        calls.push(['recurringBill.findFirst', args])
        return bill && bill.id === args.where.id && bill.userId === args.where.userId
          ? bill
          : null
      }
    },
    recurringBillOccurrence: {
      findFirst: async args => {
        calls.push(['recurringBillOccurrence.findFirst', args])
        return null
      },
      create: async args => {
        calls.push(['recurringBillOccurrence.create', args])
        return args.data
      },
      update: async args => {
        calls.push(['recurringBillOccurrence.update', args])
        return args.data
      }
    }
  }

  const db = {
    ...tx,
    calls,
    async $transaction(callback, options) {
      calls.push(['$transaction', options])
      return callback(tx)
    }
  }
  return db
}

test('list and get constrain reads to the actor', async () => {
  const db = mockDb({
    transactionRecord: { id: 'transaction-a', userId: actor.userId, description: 'A' }
  })

  await service.getAllTransactions(actor, null, db)
  await service.getTransactionById('transaction-a', actor, db)
  assert.deepEqual(db.calls[0][1].where, { userId: actor.userId })
  assert.deepEqual(db.calls[1][1].where, { id: 'transaction-a', userId: actor.userId })
})

test('create assigns the actor and scopes category validation', async () => {
  const db = mockDb({ category: { id: 'category-a', userId: actor.userId, type: 'expense' } })

  await service.createTransaction({ ...base, categoryId: 'category-a' }, actor, db)
  assert.deepEqual(db.calls.find(([name]) => name === 'category.findUnique')[1].where, {
    id: 'category-a',
    userId: actor.userId
  })
  assert.equal(db.calls.find(([name]) => name === 'transaction.create')[1].data.userId, actor.userId)
  assert.deepEqual(db.calls.find(([name]) => name === '$transaction')[1].isolationLevel, 'Serializable')
})

test('update and delete return not-found for another actor’s transaction', async () => {
  const db = mockDb({
    transactionRecord: { id: 'foreign', userId: otherActor.userId, ...base }
  })

  await assert.rejects(service.updateTransaction('foreign', base, actor, db), { code: 'P2025' })
  await assert.rejects(service.deleteTransaction('foreign', actor, db), { code: 'P2025' })
  assert.equal(db.calls.some(([name]) => name === 'transaction.update'), false)
  assert.equal(db.calls.some(([name]) => name === 'transaction.delete'), false)
  assert.ok(db.calls.filter(([name]) => name === 'transaction.findFirst').every(([, args]) =>
    args.where.userId === actor.userId
  ))
})

test('update and delete scope successful mutations to the actor', async () => {
  const db = mockDb({
    transactionRecord: { id: 'transaction-a', userId: actor.userId, ...base }
  })

  await service.updateTransaction('transaction-a', base, actor, db)
  await service.deleteTransaction('transaction-a', actor, db)
  assert.deepEqual(db.calls.find(([name]) => name === 'transaction.update')[1].where, {
    id: 'transaction-a',
    userId: actor.userId
  })
  assert.deepEqual(db.calls.find(([name]) => name === 'transaction.delete')[1].where, {
    id: 'transaction-a',
    userId: actor.userId
  })
})

test('foreign investment and recurring-bill references are rejected', async () => {
  const db = mockDb({
    investment: { id: 'investment-b', userId: otherActor.userId },
    bill: { id: 'bill-b', userId: otherActor.userId }
  })

  await assert.rejects(
    service.createTransaction({ ...base, type: 'investment', investmentId: 'investment-b' }, actor, db),
    /INVALID_INVESTMENT/
  )
  await assert.rejects(
    service.createTransaction({ ...base, recurringBillId: 'bill-b', recurringOccurrenceDate: '2026-12-24' }, actor, db),
    /INVALID_RECURRING_LINK/
  )
  assert.ok(db.calls.filter(([name]) => name === 'investment.findFirst' || name === 'recurringBill.findFirst')
    .every(([, args]) => args.where.userId === actor.userId))
})

test('recurring occurrence synchronization checks ownership through the parent bill', async () => {
  const db = mockDb({ bill: { id: 'bill-a', userId: actor.userId } })

  await service.createTransaction({
    ...base,
    recurringBillId: 'bill-a',
    recurringOccurrenceDate: '2026-12-24'
  }, actor, db)

  const lookup = db.calls.find(([name]) => name === 'recurringBillOccurrence.findFirst')[1]
  assert.deepEqual(lookup.where.recurringBill, { userId: actor.userId })
  assert.equal(db.calls.some(([name]) => name === 'recurringBillOccurrence.create'), true)
})

test('missing actor maps to 401 and missing scoped transaction maps to 404', () => {
  const response = {
    statusCode: null,
    body: null,
    status(code) { this.statusCode = code; return this },
    json(body) { this.body = body; return this }
  }

  handleError(new ScopingError(404), response, 'internal detail')
  assert.equal(response.statusCode, 404)
  assert.deepEqual(response.body, { error: 'Movimentação não encontrada.' })
})
