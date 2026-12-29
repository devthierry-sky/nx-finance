import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseTransactionPagination } from '../src/lib/transactionPagination.js'

test('mantém modo legado quando paginação não é informada', () => {
  assert.deepEqual(parseTransactionPagination({}), {
    success: true,
    data: null
  })
})

test('aceita página e tamanho inteiros positivos até o limite de 100', () => {
  assert.deepEqual(parseTransactionPagination({ page: '2', pageSize: '100' }), {
    success: true,
    data: { page: 2, pageSize: 100 }
  })
})

test('mantém o contrato de paginação com parâmetros válidos e ignora campos extras', () => {
  assert.deepEqual(parseTransactionPagination({ page: '3', pageSize: '25', sort: 'asc' }), {
    success: true,
    data: { page: 3, pageSize: 25 }
  })
})

test('rejeita parâmetros ausentes em par, malformados, inválidos ou acima do limite', () => {
  for (const query of [
    { page: '1' },
    { pageSize: '10' },
    { page: '', pageSize: '10' },
    { page: '0', pageSize: '10' },
    { page: '-1', pageSize: '10' },
    { page: '+1', pageSize: '10' },
    { page: ' 1', pageSize: '10' },
    { page: '1e2', pageSize: '10' },
    { page: '1.5', pageSize: '10' },
    { page: '1', pageSize: '0' },
    { page: '1', pageSize: '1.5' },
    { page: '1', pageSize: '101' },
    { page: '9007199254740992', pageSize: '10' },
    { page: '9007199254740991', pageSize: '100' }
  ]) {
    assert.deepEqual(parseTransactionPagination(query), { success: false })
  }
})

test('aceita filtro por cartão (uuid ou "none" para sem cartão) e rejeita valor inválido', () => {
  const cardId = '123e4567-e89b-12d3-a456-426614174000'
  assert.deepEqual(parseTransactionPagination({ page: '1', pageSize: '10', creditCardId: cardId }), {
    success: true,
    data: { page: 1, pageSize: 10, creditCardId: cardId }
  })
  assert.deepEqual(parseTransactionPagination({ page: '1', pageSize: '10', creditCardId: 'none' }), {
    success: true,
    data: { page: 1, pageSize: 10, creditCardId: 'none' }
  })
  assert.deepEqual(parseTransactionPagination({ page: '1', pageSize: '10', creditCardId: 'todos' }), { success: false })
})

test('aceita o último offset seguro e rejeita o primeiro offset inseguro', () => {
  assert.deepEqual(parseTransactionPagination({ page: '90071992547410', pageSize: '100' }), {
    success: true,
    data: { page: 90071992547410, pageSize: 100 }
  })

  assert.deepEqual(parseTransactionPagination({ page: '90071992547411', pageSize: '100' }), {
    success: false
  })
})
