import { test } from 'node:test'
import assert from 'node:assert/strict'
import { creditCardInvoiceInternals } from '../src/services/creditCardInvoiceService.js'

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

test('invoice close and due dates clamp to short month lengths', () => {
  assert.equal(creditCardInvoiceInternals.dateAtMonthDay(2027 * 12 + 1, 31), '2027-02-28')
  const period = creditCardInvoiceInternals.invoicePeriodFor(new Date('2027-01-31T00:00:00.000Z'), { closingDay: 31, dueDay: 31 })
  assert.equal(period.periodEnd, '2027-01-31')
  assert.equal(period.dueDate, '2027-02-28')
})
