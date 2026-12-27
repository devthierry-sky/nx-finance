import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  buildMonthlyInstallmentDates,
  formatInstallmentDescription
} from '../src/services/transactionInstallments.js'

test('buildMonthlyInstallmentDates gera parcelas mensais até a data final inclusive', () => {
  assert.deepEqual(
    buildMonthlyInstallmentDates('2026-12-25', '2027-03-25'),
    ['2026-12-25', '2027-01-25', '2027-02-25', '2027-03-25']
  )
})

test('buildMonthlyInstallmentDates ajusta dia 31 para o último dia em meses menores', () => {
  assert.deepEqual(
    buildMonthlyInstallmentDates('2026-01-31', '2026-04-30'),
    ['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30']
  )
})

test('buildMonthlyInstallmentDates retorna apenas a data inicial quando sem data final e vazio se inválida', () => {
  assert.deepEqual(buildMonthlyInstallmentDates('2026-12-25', ''), ['2026-12-25'])
  assert.deepEqual(buildMonthlyInstallmentDates('2026-12-25', '2026-12-20'), [])
})

test('formatInstallmentDescription numera parcelas respeitando limite de 100 caracteres', () => {
  assert.equal(formatInstallmentDescription('Cartão Inter', 0, 1), 'Cartão Inter')
  assert.equal(formatInstallmentDescription('Cartão Inter', 1, 6), 'Cartão Inter (2/6)')
  const longName = 'A'.repeat(100)
  const formatted = formatInstallmentDescription(longName, 0, 12)
  assert.equal(formatted.length, 100)
  assert.ok(formatted.endsWith(' (1/12)'))
})
