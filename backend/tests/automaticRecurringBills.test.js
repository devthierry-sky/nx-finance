import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  isBillDueOnDate,
  processAutomaticRecurringBills
} from '../src/services/recurringBillService.js'

const base = { startDate: new Date('2026-01-10T00:00:00.000Z'), endDate: null, dueDay: 10 }

test('automatic recurring schedule honors weekly and biweekly anchors', () => {
  assert.equal(isBillDueOnDate({ ...base, frequency: 'weekly' }, '2026-01-17'), true)
  assert.equal(isBillDueOnDate({ ...base, frequency: 'biweekly' }, '2026-01-24'), true)
  assert.equal(isBillDueOnDate({ ...base, frequency: 'biweekly' }, '2026-01-17'), false)
})

test('monthly schedule adjusts day 31 to short month and respects the period', () => {
  assert.equal(isBillDueOnDate({ ...base, dueDay: 31, frequency: 'monthly' }, '2026-02-28'), true)
  assert.equal(isBillDueOnDate({ ...base, dueDay: 31, frequency: 'monthly' }, '2026-02-27'), false)
  assert.equal(isBillDueOnDate({ ...base, frequency: 'quarterly' }, '2026-02-10'), false)
})

test('automatic recurring bills create one pending occurrence on the due date', async () => {
  const bill = {
    id: 'bill-1',
    userId: 'user-1',
    frequency: 'monthly',
    startDate: new Date('2026-01-27T00:00:00.000Z'),
    endDate: null,
    dueDay: 27,
    amount: 125.5
  }
  const occurrences = new Map()
  const transactions = []
  const db = {
    recurringBill: {
      findMany: async () => [bill]
    },
    $transaction: async run => run({
      recurringBill: {
        findFirst: async ({ where }) => where.id === bill.id && where.userId === bill.userId ? bill : null
      },
      recurringBillOccurrence: {
        findUnique: async ({ where }) => occurrences.get(where.recurringBillId_dueDate.dueDate.toISOString()) ?? null,
        create: async ({ data }) => {
          const occurrence = {
            id: `occurrence-${occurrences.size + 1}`,
            ...data,
            isPaid: false,
            paidAt: null,
            transactionId: null
          }
          occurrences.set(data.dueDate.toISOString(), occurrence)
          return occurrence
        }
      },
      transaction: {
        create: async ({ data }) => {
          const transaction = { id: `transaction-${transactions.length + 1}`, ...data }
          transactions.push(transaction)
          return transaction
        },
        findFirst: async () => null
      }
    })
  }

  const firstRun = await processAutomaticRecurringBills('2026-12-27', { db })
  const secondRun = await processAutomaticRecurringBills('2026-12-27', { db })
  const occurrence = [...occurrences.values()][0]

  assert.equal(firstRun.created, 1)
  assert.equal(secondRun.created, 0)
  assert.equal(occurrences.size, 1)
  assert.equal(occurrence.isPaid, false)
  assert.equal(occurrence.transactionId, null)
  assert.equal(transactions.length, 0)
})

test('conta recorrente no cartão lança a despesa automaticamente no vencimento', async () => {
  const bill = {
    id: 'bill-card',
    userId: 'user-1',
    frequency: 'monthly',
    startDate: new Date('2026-01-27T00:00:00.000Z'),
    endDate: null,
    dueDay: 27,
    amount: 99.9,
    categoryId: null,
    creditCardId: 'card-1',
    autoCreate: true
  }
  const occurrences = new Map()
  const transactions = []
  const tx = {
    recurringBill: {
      findFirst: async ({ where }) => where.id === bill.id && where.userId === bill.userId ? bill : null
    },
    recurringBillOccurrence: {
      findUnique: async ({ where }) => occurrences.get(where.recurringBillId_dueDate.dueDate.toISOString()) ?? null,
      create: async ({ data }) => {
        const occurrence = {
          id: `occurrence-${occurrences.size + 1}`,
          ...data,
          isPaid: false,
          paidAt: null,
          transactionId: null
        }
        occurrences.set(data.dueDate.toISOString(), occurrence)
        return occurrence
      },
      update: async ({ where, data }) => {
        const occurrence = [...occurrences.values()].find(item => item.id === where.id)
        Object.assign(occurrence, data)
        return occurrence
      }
    },
    transaction: {
      create: async ({ data }) => {
        const transaction = { id: `transaction-${transactions.length + 1}`, ...data }
        transactions.push(transaction)
        return transaction
      },
      findFirst: async ({ where }) => {
        if (where.id) return transactions.find(item => item.id === where.id) ?? null
        return transactions.find(item =>
          item.recurringBillId === where.recurringBillId &&
          item.recurringOccurrenceDate.toISOString() === where.recurringOccurrenceDate.toISOString()) ?? null
      },
      update: async ({ where, data }) => {
        const transaction = transactions.find(item => item.id === where.id)
        Object.assign(transaction, data)
        return transaction
      }
    }
  }
  const db = {
    recurringBill: {
      findMany: async () => [bill]
    },
    $transaction: async run => run(tx)
  }

  const firstRun = await processAutomaticRecurringBills('2026-12-27', { db })
  const secondRun = await processAutomaticRecurringBills('2026-12-27', { db })
  const occurrence = [...occurrences.values()][0]

  assert.equal(firstRun.created, 1)
  assert.equal(secondRun.created, 0)
  assert.equal(occurrences.size, 1)
  assert.equal(occurrence.isPaid, true)
  assert.equal(transactions.length, 1)
  assert.equal(transactions[0].creditCardId, 'card-1')
  assert.equal(transactions[0].recurringBillId, 'bill-card')
  assert.equal(occurrence.transactionId, transactions[0].id)
})
