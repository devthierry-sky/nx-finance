import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { installMemoryStorage } from './helpers/memoryStorage.js'

installMemoryStorage()
globalThis.sessionStorage = globalThis.localStorage

const { readSessionState, writeSessionState } = await import('../src/services/uiState.js')

beforeEach(() => sessionStorage.clear())

test('retorna o fallback quando não há estado salvo', () => {
  assert.equal(readSessionState('ausente', 12), 12)
  assert.deepEqual(readSessionState('ausente', () => ({ a: 1 })), { a: 1 })
})

test('grava e lê objetos preservando o tipo', () => {
  writeSessionState('filtros', { type: 'expense', month: '2026-12' })
  assert.deepEqual(readSessionState('filtros', null), { type: 'expense', month: '2026-12' })
})

test('valor corrompido volta ao fallback sem quebrar', () => {
  sessionStorage.setItem('monevo_ui:quebrado', '{nao-json')
  assert.equal(readSessionState('quebrado', 'padrão'), 'padrão')
})
