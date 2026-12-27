import { test } from 'node:test'
import assert from 'node:assert/strict'
import { assertSafeTestDatabase } from './helpers.js'

// 100% sem banco real: apenas valida a lógica da guarda assertSafeTestDatabase.
// Não conecta ao PostgreSQL nem lê .env real (passa objetos env explícitos).

test('assertSafeTestDatabase recusa DATABASE_URL ausente', () => {
  assert.throws(
    () => assertSafeTestDatabase({}),
    /DATABASE_URL não definida/
  )
})

test('assertSafeTestDatabase recusa DATABASE_URL malformada', () => {
  assert.throws(
    () => assertSafeTestDatabase({ DATABASE_URL: 'not-a-valid-url' }),
    /DATABASE_URL malformada/
  )
})

test('assertSafeTestDatabase recusa banco monevo sem ALLOW_TEST_DB_MUTATION=1', () => {
  assert.throws(
    () => assertSafeTestDatabase({ DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/monevo' }),
    /não termina em _test/
  )
})

test('assertSafeTestDatabase aceita banco monevo_test', () => {
  assert.doesNotThrow(
    () => assertSafeTestDatabase({ DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/monevo_test' })
  )
})

test('assertSafeTestDatabase aceita quando ALLOW_TEST_DB_MUTATION=1', () => {
  assert.doesNotThrow(
    () => assertSafeTestDatabase({ DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/monevo', ALLOW_TEST_DB_MUTATION: '1' })
  )
})

test('assertSafeTestDatabase process.env é o fallback quando env não é informado', () => {
  const original = process.env.DATABASE_URL
  const originalAllow = process.env.ALLOW_TEST_DB_MUTATION
  try {
    delete process.env.DATABASE_URL
    delete process.env.ALLOW_TEST_DB_MUTATION
    assert.throws(() => assertSafeTestDatabase(), /DATABASE_URL não definida/)
  } finally {
    if (original === undefined) delete process.env.DATABASE_URL
    else process.env.DATABASE_URL = original
    if (originalAllow === undefined) delete process.env.ALLOW_TEST_DB_MUTATION
    else process.env.ALLOW_TEST_DB_MUTATION = originalAllow
  }
})
