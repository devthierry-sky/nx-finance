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

test('trocar o cartão de despesa vinculada a recorrente preserva o vínculo e sincroniza a ocorrência', async () => {
  const billId = '123e4567-e89b-12d3-a456-426614174001'
  const current = {
    id: 'tx-linked',
    userId: actor.userId,
    description: 'Energia',
    amount: '154.41',
    type: 'expense',
    date: new Date('2026-12-17T00:00:00.000Z'),
    categoryId: null,
    notes: null,
    recurringBillId: billId,
    recurringOccurrenceDate: new Date('2026-12-17T00:00:00.000Z'),
    investmentId: null,
    creditCardId: null
  }
  const occurrence = {
    id: 'occ-1',
    recurringBillId: billId,
    dueDate: new Date('2026-12-17T00:00:00.000Z'),
    amount: '154.41',
    isPaid: true,
    paidAt: new Date('2026-12-17T12:00:00.000Z'),
    transactionId: current.id
  }
  let updatedData = null
  const tx = {
    transaction: {
      findFirst: async ({ where }) => where.id === current.id ? current : null,
      update: async ({ data }) => {
        updatedData = data
        return { ...current, ...data }
      }
    },
    recurringBillOccurrence: {
      findFirst: async ({ where }) => {
        // O Prisma rejeita a chave composta em findFirst: é exatamente o
        // formato inválido que causava "Erro ao atualizar movimentação.".
        if ('recurringBillId_dueDate' in where) throw new Error('Unknown argument `recurringBillId_dueDate`')
        return occurrence
      },
      update: async () => occurrence
    }
  }
  const db = {
    creditCard: { findFirst: async () => ({ id: cardId }) },
    recurringBill: { findFirst: async () => ({ id: billId }) },
    $transaction: async run => run(tx)
  }

  const updated = await updateTransaction(current.id, {
    description: 'Energia',
    amount: '154.41',
    type: 'expense',
    date: '2026-12-17',
    categoryId: null,
    notes: null,
    creditCardId: cardId
    // recurringBillId/recurringOccurrenceDate omitidos: edição parcial
    // (cartão na lista) deve preservar o vínculo, não removê-lo.
  }, actor, db)

  assert.equal(updated.creditCardId, cardId)
  assert.equal(updated.recurringBillId, billId)
  assert.equal(updatedData.recurringBillId, billId)
  assert.equal(updatedData.recurringOccurrenceDate.toISOString(), '2026-12-17T00:00:00.000Z')
})
