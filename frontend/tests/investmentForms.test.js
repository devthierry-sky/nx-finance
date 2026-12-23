import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  computeOperationPreview,
  filterAssets,
  getOperationTypesForAsset,
  resolveOperationType
} from '../src/services/investmentForms.js'

const variableAsset = { id: 'a1', name: 'TAEE11', ticker: 'TAEE11', assetClass: 'Ações' }
const fixedAsset = { id: 'f1', name: 'CDB Inter', ticker: null, assetClass: 'Renda fixa' }

test('tipos de operação variam conforme a classe do ativo', () => {
  assert.deepEqual(getOperationTypesForAsset(variableAsset), ['buy', 'sell', 'initial_position'])
  assert.deepEqual(getOperationTypesForAsset(fixedAsset), ['contribution', 'redemption', 'initial_position'])
  assert.deepEqual(getOperationTypesForAsset(null), ['buy', 'sell', 'initial_position'])
})

test('tipo é ajustado ao trocar de ativo', () => {
  assert.equal(resolveOperationType('buy', fixedAsset), 'contribution')
  assert.equal(resolveOperationType('contribution', variableAsset), 'buy')
  assert.equal(resolveOperationType('sell', variableAsset), 'sell')
  assert.equal(resolveOperationType('redemption', fixedAsset), 'redemption')
})

test('filtro de ativos combina classe e busca por nome/ticker', () => {
  const positions = [
    variableAsset,
    { id: 'a2', name: 'MXRF11', ticker: 'MXRF11', assetClass: 'FIIs' },
    fixedAsset
  ]

  assert.deepEqual(
    filterAssets(positions, { assetClass: 'all', search: '' }).map(p => p.id),
    ['a1', 'a2', 'f1']
  )
  assert.deepEqual(
    filterAssets(positions, { assetClass: 'FIIs' }).map(p => p.id),
    ['a2']
  )
  assert.deepEqual(
    filterAssets(positions, { search: 'cdb' }).map(p => p.id),
    ['f1']
  )
  assert.deepEqual(
    filterAssets(positions, { assetClass: 'Ações', search: 'mxrf' }),
    []
  )
})

test('prévia da compra soma taxas e a venda desconta', () => {
  assert.deepEqual(
    computeOperationPreview({ type: 'buy', quantity: 10, unitPrice: 30, fees: 5 }),
    { gross: 300, total: 305 }
  )
  assert.deepEqual(
    computeOperationPreview({ type: 'sell', quantity: 10, unitPrice: 30, fees: 5 }),
    { gross: 300, total: 295 }
  )
})

test('prévia de aporte e resgate usa o valor informado', () => {
  assert.deepEqual(
    computeOperationPreview({ type: 'contribution', amount: 1000 }),
    { gross: 1000, total: 1000 }
  )
  assert.deepEqual(
    computeOperationPreview({ type: 'redemption', amount: 1000, fees: 15 }),
    { gross: 1000, total: 985 }
  )
})

test('prévia da posição inicial aceita quantidade/preço ou valor total', () => {
  assert.deepEqual(
    computeOperationPreview({ type: 'initial_position', quantity: 10, unitPrice: 20 }),
    { gross: 200, total: 200 }
  )
  assert.deepEqual(
    computeOperationPreview({ type: 'initial_position', amount: 150 }),
    { gross: 150, total: 150 }
  )
  assert.deepEqual(
    computeOperationPreview({ type: 'initial_position' }),
    { gross: null, total: null }
  )
})

test('prévia sem dados suficientes não inventa valores', () => {
  assert.deepEqual(
    computeOperationPreview({ type: 'buy', quantity: '', unitPrice: '' }),
    { gross: null, total: null }
  )
})
