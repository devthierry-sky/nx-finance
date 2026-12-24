import { test } from 'node:test'
import assert from 'node:assert/strict'
import { getOccurrenceTemporalStatus } from '../src/services/recurringOccurrences.js'

const now = new Date(2026, 11, 24, 15, 30)

test('conta paga permanece paga independentemente do mês', () => {
  assert.deepEqual(
    getOccurrenceTemporalStatus({ dueDate: '2026-11-10', status: 'paid', selectedMonth: '2026-11', now }),
    { status: 'paid', relativeLabel: 'Pago' }
  )
  assert.deepEqual(
    getOccurrenceTemporalStatus({ dueDate: '2026-12-10', status: 'paid', selectedMonth: '2026-12', now }),
    { status: 'paid', relativeLabel: 'Pago' }
  )
  assert.deepEqual(
    getOccurrenceTemporalStatus({ dueDate: 'invalid', status: 'paid', now }),
    { status: 'paid', relativeLabel: 'Pago' }
  )
})

test('mês atual usa a data de referência para status e rótulo relativo', () => {
  assert.deepEqual(
    getOccurrenceTemporalStatus({ dueDate: '2026-12-24', status: 'pending', selectedMonth: '2026-12', now }),
    { status: 'pending', relativeLabel: 'Vence hoje' }
  )
  assert.deepEqual(
    getOccurrenceTemporalStatus({ dueDate: '2026-12-25', status: 'pending', selectedMonth: '2026-12', now }),
    { status: 'pending', relativeLabel: 'Vence amanhã' }
  )
  assert.deepEqual(
    getOccurrenceTemporalStatus({ dueDate: '2026-12-29', status: 'pending', selectedMonth: '2026-12', now }),
    { status: 'pending', relativeLabel: 'Vence em 5 dias' }
  )
  assert.deepEqual(
    getOccurrenceTemporalStatus({ dueDate: '2026-12-23', status: 'pending', selectedMonth: '2026-12', now }),
    { status: 'overdue', relativeLabel: 'Atrasado há 1 dia' }
  )
  assert.deepEqual(
    getOccurrenceTemporalStatus({ dueDate: '2026-12-20', status: 'pending', selectedMonth: '2026-12', now }),
    { status: 'overdue', relativeLabel: 'Atrasado há 4 dias' }
  )
})

test('mês passado não pago fica atrasado sem rótulo relativo ao dia real', () => {
  assert.deepEqual(
    getOccurrenceTemporalStatus({ dueDate: '2026-11-05', status: 'pending', selectedMonth: '2026-11', now }),
    { status: 'overdue', relativeLabel: 'Não paga' }
  )
})

test('mês futuro não pago fica pendente com rótulo agendada', () => {
  assert.deepEqual(
    getOccurrenceTemporalStatus({ dueDate: '2027-01-10', status: 'pending', selectedMonth: '2027-01', now }),
    { status: 'pending', relativeLabel: 'Agendada' }
  )
})

test('entradas ausentes ou inválidas caem em fallback pendente sem rótulo', () => {
  assert.deepEqual(
    getOccurrenceTemporalStatus({ dueDate: '2026-12-24', status: 'pending', now }),
    { status: 'pending', relativeLabel: '' }
  )
  assert.deepEqual(
    getOccurrenceTemporalStatus({ dueDate: '2026-02-31', status: 'pending', selectedMonth: '2026-12', now }),
    { status: 'pending', relativeLabel: '' }
  )
  assert.deepEqual(
    getOccurrenceTemporalStatus({ dueDate: '2026-12-24', status: 'pending', selectedMonth: '2026-12', now: new Date('invalid') }),
    { status: 'pending', relativeLabel: '' }
  )
})
