import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createTransaction, updateTransaction } from '../src/services/transactionService.js'

const actor = { userId: 'user-1' }
const cardId = '123e4567-e89b-12d3-a456-426614174000'
// Sem categoryId e sem transaction.count, a validação de cartão roda antes de
// qualquer acesso ao banco: o stub vazio é suficiente.
const dbSemBanco = {}

const base = {
  description: 'Compra no cartão',
  amount: '10.00',
  date: '2027-01-10',
  notes: null,
  categoryId: null,
  recurringBillId: null,
  recurringOccurrenceDate: null,
  investmentId: null
}

test('rejeita cartão em movimentação que não é despesa (criar e editar)', async () => {
  await assert.rejects(
    () => createTransaction({ ...base, type: 'income', creditCardId: cardId }, actor, dbSemBanco),
    /INVALID_CREDIT_CARD/
  )
  await assert.rejects(
    () => updateTransaction('tx-1', { ...base, type: 'investment', creditCardId: cardId }, actor, dbSemBanco),
    /INVALID_CREDIT_CARD/
  )
})
