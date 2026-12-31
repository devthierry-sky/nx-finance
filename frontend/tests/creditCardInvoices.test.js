import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  getInvoicePeriodFor,
  getInvoicePeriodLabel,
  getInvoicePeriodShortLabel,
  getCardOptionLabel,
  getInvoiceDueHint,
  summarizeInvoices
} from '../src/services/creditCardInvoices.js'

const card = { name: 'Nubank', lastFour: '1234', closingDay: 25, dueDay: 5 }

test('getInvoicePeriodFor coloca a compra na fatura que fecha depois dela', () => {
  assert.deepEqual(getInvoicePeriodFor('2026-12-25', card), {
    periodStart: '2026-11-26',
    periodEnd: '2026-12-25',
    dueDate: '2027-01-05'
  })
  assert.deepEqual(getInvoicePeriodFor('2026-12-26', card), {
    periodStart: '2026-12-26',
    periodEnd: '2027-01-25',
    dueDate: '2027-02-05'
  })
})

test('getInvoicePeriodFor vence no mesmo mês quando vencimento é depois do fechamento', () => {
  assert.equal(getInvoicePeriodFor('2027-01-10', { closingDay: 1, dueDay: 10 }).dueDate, '2027-02-10')
  assert.equal(getInvoicePeriodFor('2027-01-10', { closingDay: 10, dueDay: 10 }).dueDate, '2027-02-10')
})

test('getInvoicePeriodFor ajusta o dia 31 para o último dia do mês', () => {
  const period = getInvoicePeriodFor('2027-01-31', { closingDay: 31, dueDay: 31 })
  assert.equal(period.periodEnd, '2027-01-31')
  assert.equal(period.dueDate, '2027-02-28')
})

test('getInvoicePeriodFor retorna null para data ou cartão inválidos', () => {
  assert.equal(getInvoicePeriodFor('', card), null)
  assert.equal(getInvoicePeriodFor('2027-02-30', card), null)
  assert.equal(getInvoicePeriodFor('2027-01-10', null), null)
  assert.equal(getInvoicePeriodFor('2027-01-10', { closingDay: 0, dueDay: 5 }), null)
})

test('getCardOptionLabel resume nome, finais e ciclo do cartão', () => {
  assert.equal(getCardOptionLabel(card), 'Nubank •••• 1234 · fecha dia 25, vence dia 5')
  assert.equal(getCardOptionLabel({ name: 'Inter' }), 'Inter')
})

test('summarizeInvoices soma por estado e aponta a próxima fatura a vencer', () => {
  const invoices = [
    { status: 'open', total: 100.1, dueDate: '2027-02-05', periodEnd: '2027-01-25' },
    { status: 'closed', total: 200, dueDate: '2027-01-05', periodEnd: '2026-12-25' },
    { status: 'paid', total: 50, dueDate: '2026-12-05', periodEnd: '2026-11-25' }
  ]
  const summary = summarizeInvoices(invoices)
  assert.deepEqual(
    { open: summary.open, closed: summary.closed, paid: summary.paid },
    {
      open: { count: 1, totalCents: 10010, total: 100.1 },
      closed: { count: 1, totalCents: 20000, total: 200 },
      paid: { count: 1, totalCents: 5000, total: 50 }
    }
  )
  assert.equal(summary.nextDueInvoice, invoices[1])
  assert.equal(summarizeInvoices([]).nextDueInvoice, null)
})

test('getInvoicePeriodLabel mostra mês/mês quando o ciclo cruza meses', () => {
  assert.equal(
    getInvoicePeriodLabel({ periodStart: '2026-11-02', periodEnd: '2026-12-01' }),
    'novembro/dezembro de 2026'
  )
  assert.equal(
    getInvoicePeriodLabel({ periodStart: '2026-12-02', periodEnd: '2027-01-01' }),
    'dezembro de 2026/janeiro de 2027'
  )
  assert.equal(
    getInvoicePeriodLabel({ periodStart: '2026-12-01', periodEnd: '2026-12-31' }),
    'dezembro de 2026'
  )
  assert.equal(getInvoicePeriodShortLabel({ periodStart: '2026-11-02', periodEnd: '2026-12-01' }), 'nov/dez')
  assert.equal(getInvoicePeriodShortLabel({ periodStart: '2026-12-01', periodEnd: '2026-12-31' }), 'dez')
})

test('getInvoiceDueHint descreve fechamento e vencimento em relação a hoje', () => {
  assert.equal(getInvoiceDueHint({ status: 'open', periodEnd: '2027-01-25', dueDate: '2027-02-05' }, '2027-01-20'), 'fecha em 5 dias')
  assert.equal(getInvoiceDueHint({ status: 'closed', periodEnd: '2026-12-25', dueDate: '2027-01-05' }, '2027-01-05'), 'vence hoje')
  assert.equal(getInvoiceDueHint({ status: 'closed', periodEnd: '2026-12-25', dueDate: '2027-01-05' }, '2027-01-08'), 'vencida há 3 dias')
  assert.equal(getInvoiceDueHint({ status: 'paid', periodEnd: '2026-12-25', dueDate: '2027-01-05' }, '2027-01-08'), '')
})
