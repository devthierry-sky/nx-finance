import { test } from 'node:test'
import assert from 'node:assert/strict'
import { creditCardInvoiceInternals, setCreditCardInvoicePaid } from '../src/services/creditCardInvoiceService.js'

test('invoice cycle assigns purchases on close day to current cycle and later purchases to next', () => {
  const card = { closingDay: 25, dueDay: 5 }
  assert.deepEqual(creditCardInvoiceInternals.invoicePeriodFor(new Date('2026-12-25T00:00:00.000Z'), card), {
    periodMonth: 2026 * 12 + 11,
    periodStart: '2026-11-26',
    periodEnd: '2026-12-25',
    dueDate: '2027-01-05'
  })
  assert.deepEqual(creditCardInvoiceInternals.invoicePeriodFor(new Date('2026-12-26T00:00:00.000Z'), card), {
    periodMonth: 2026 * 12 + 12,
    periodStart: '2026-12-26',
    periodEnd: '2027-01-25',
    dueDate: '2027-02-05'
  })
})

test('fatura aberta pode ser marcada como paga antes do fechamento', async () => {
  const card = { id: 'card-1', userId: 'user-1', name: 'Neon', closingDay: 1, dueDay: 5, color: null }
  let upsertArgs = null
  const db = {
    creditCard: {
      findMany: async () => [card],
      findFirst: async () => card
    },
    transaction: {
      findMany: async () => [{
        id: 'tx-1', creditCardId: card.id, description: 'Compra',
        amount: 10, date: new Date('2026-12-30T00:00:00.000Z')
      }]
    },
    creditCardInvoice: {
      findMany: async () => [],
      upsert: async args => {
        upsertArgs = args
        return { paidAt: args.create.paidAt, paidAmount: args.create.paidAmount }
      }
    }
  }
  const now = new Date('2026-12-30T12:00:00.000Z')

  const result = await setCreditCardInvoicePaid(
    { userId: 'user-1' },
    { creditCardId: card.id, periodEnd: '2027-01-01', paid: true, now, db }
  )

  assert.deepEqual(result, { paidAt: now, paidAmount: 10 })
  assert.equal(upsertArgs.create.creditCardId, card.id)
  assert.equal(upsertArgs.create.periodEnd.toISOString(), '2027-01-01T00:00:00.000Z')
})

test('invoice close and due dates clamp to short month lengths', () => {
  assert.equal(creditCardInvoiceInternals.dateAtMonthDay(2027 * 12 + 1, 31), '2027-02-28')
  const period = creditCardInvoiceInternals.invoicePeriodFor(new Date('2027-01-31T00:00:00.000Z'), { closingDay: 31, dueDay: 31 })
  assert.equal(period.periodEnd, '2027-01-31')
  assert.equal(period.dueDate, '2027-02-28')
})
