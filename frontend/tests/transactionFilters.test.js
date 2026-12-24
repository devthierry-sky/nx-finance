import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  createDefaultFilters,
  createDrillDownFilters
} from '../src/services/transactionFilters.js'

test('createDrillDownFilters preserva ordenação e define mês, tipo e categoria', () => {
  const current = {
    ...createDefaultFilters(),
    monthYear: '2026-12',
    type: 'income',
    category: 'old',
    search: 'mercado',
    sortBy: 'amount',
    sortOrder: 'asc',
    valueRange: { min: '10', max: '500' }
  }

  const filters = createDrillDownFilters(current, {
    type: 'expense',
    categoryId: 'cat-1',
    monthYear: '2026-11'
  })

  assert.equal(filters.monthYear, '2026-11')
  assert.equal(filters.type, 'expense')
  assert.equal(filters.category, 'cat-1')
  assert.equal(filters.search, '')
  assert.deepEqual(filters.valueRange, { min: '', max: '' })
  assert.equal(filters.sortBy, 'amount')
  assert.equal(filters.sortOrder, 'asc')
})

test('createDrillDownFilters usa padrões seguros quando opções ou filtros faltam', () => {
  const filters = createDrillDownFilters(null, { monthYear: '2026-10' })

  assert.equal(filters.monthYear, '2026-10')
  assert.equal(filters.type, 'all')
  assert.equal(filters.category, 'all')
  assert.equal(filters.search, '')
  assert.deepEqual(filters.valueRange, { min: '', max: '' })
  assert.equal(filters.sortBy, 'date')
  assert.equal(filters.sortOrder, 'desc')
})

test('createDrillDownFilters usa monthYear atual quando não informado', () => {
  const current = { ...createDefaultFilters(), monthYear: '2026-08' }
  const filters = createDrillDownFilters(current, { type: 'income' })

  assert.equal(filters.monthYear, '2026-08')
  assert.equal(filters.type, 'income')
  assert.equal(filters.category, 'all')
})
