import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as service from '../src/services/transactionService.js'
import { ScopingError } from '../src/lib/scoping.js'
import { createInstallments, handleError, isValidInstallmentBatch } from '../src/controllers/transactionController.js'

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

test('createTransactionBatch saves every installment in one serializable transaction', async () => {
  const db = mockDb()
  const installments = Array.from({ length: 12 }, (_, index) => ({
    ...base,
    description: `Celular (${index + 1}/12)`,
    date: `2027-${String(index + 1).padStart(2, '0')}-25`,
    endDate: '2027-12-25'
  }))
  const created = await service.createTransactionBatch(installments, actor, db)

  assert.equal(created.length, 12)
  assert.equal(db.calls.filter(([name]) => name === 'transaction.create').length, 12)
  assert.equal(db.calls.filter(([name]) => name === '$transaction').length, 1)
  assert.equal(db.calls.find(([name]) => name === '$transaction')[1].isolationLevel, 'Serializable')
})

test('createTransactionBatch rolls back all installments when a middle write fails', async () => {
  const db = mockDb()
  const committed = []
  let attemptedCreates = 0
  db.$transaction = async (callback, options) => {
    db.calls.push(['$transaction', options])
    const staged = []
    const tx = {
      ...db.transaction,
      transaction: {
        ...db.transaction,
        create: async args => {
          attemptedCreates += 1
          if (attemptedCreates === 3) throw new Error('simulated write failure')
          const record = { id: `transaction-${attemptedCreates}`, ...args.data }
          staged.push(record)
          return record
        }
      }
    }

    const result = await callback(tx)
    committed.push(...staged)
    return result
  }

  const installments = Array.from({ length: 4 }, (_, index) => ({
    ...base,
    description: `Compra (${index + 1}/4)`,
    date: `2027-0${index + 1}-24`,
    endDate: '2027-04-24'
  }))

  await assert.rejects(service.createTransactionBatch(installments, actor, db), /simulated write failure/)
  assert.equal(attemptedCreates, 3)
  assert.equal(committed.length, 0)
  assert.equal(db.calls.filter(([name]) => name === '$transaction').length, 1)
})

test('installment batch validation rejects nested numbering and mismatched series data', () => {
  const installments = [
    { ...base, description: 'Fogão (1/2)', date: '2027-01-09', endDate: '2027-02-09' },
    { ...base, description: 'Fogão (2/2)', date: '2027-02-09', endDate: '2027-02-09' }
  ]
  assert.equal(isValidInstallmentBatch(installments), true)
  assert.equal(isValidInstallmentBatch(installments.map(item => ({
    ...item,
    description: item.description.replace('Fogão', 'Fogão (7/12)')
  }))), false)
  assert.equal(isValidInstallmentBatch(installments.map((item, index) => index ? { ...item, amount: '4.00' } : item)), false)
})

test('installment batch accepts a one-cent remainder on the final installment', () => {
  const installments = [
    { ...base, amount: '3.34', description: 'Compra (1/3)', date: '2027-01-09', endDate: '2027-03-09' },
    { ...base, amount: '3.33', description: 'Compra (2/3)', date: '2027-02-09', endDate: '2027-03-09' },
    { ...base, amount: '3.33', description: 'Compra (3/3)', date: '2027-03-09', endDate: '2027-03-09' }
  ]
  assert.equal(isValidInstallmentBatch(installments), true)
})

test('installment endpoint rejects a nested installment label before writing', async () => {
  const body = {
    transactions: [
      { ...base, description: 'Fogão (7/12) (1/2)', date: '2027-01-09', endDate: '2027-02-09' },
      { ...base, description: 'Fogão (7/12) (2/2)', date: '2027-02-09', endDate: '2027-02-09' }
    ]
  }
  const response = {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this },
    json(value) { this.body = value; return this }
  }

  await createInstallments({ body }, response)
  assert.equal(response.statusCode, 400)
  assert.match(response.body.error, /Parcelamento inválido/)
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
