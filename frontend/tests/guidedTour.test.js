import { test } from 'node:test'
import assert from 'node:assert/strict'
import { TOUR_STEPS } from '../src/components/tour/tourSteps.js'

const VALID_PAGES = new Set([
  'dashboard', 'transactions', 'budgets', 'goals', 'investments',
  'categories', 'recurring-bills', 'future-bills', 'credit-card-invoices', 'settings'
])

test('cada passo do tutorial tem título, texto e id único', () => {
  const ids = new Set()
  for (const step of TOUR_STEPS) {
    assert.ok(step.id, 'passo sem id')
    assert.ok(!ids.has(step.id), `id duplicado: ${step.id}`)
    ids.add(step.id)
    assert.ok(step.title?.trim(), `título vazio em ${step.id}`)
    assert.ok(step.text?.trim(), `texto vazio em ${step.id}`)
  }
  assert.ok(TOUR_STEPS.length >= 10, 'tutorial deve cobrir o fluxo principal')
})

test('passos só navegam para páginas reais do app', () => {
  for (const step of TOUR_STEPS) {
    if (step.page) assert.ok(VALID_PAGES.has(step.page), `${step.id} aponta para página inválida: ${step.page}`)
  }
})

test('etapas de ação exigem um alvo clicável e as demais não', () => {
  for (const step of TOUR_STEPS) {
    if (step.action === 'click') assert.ok(step.target, `${step.id} é de ação mas não tem alvo`)
    else assert.equal(step.action, undefined, `${step.id} tem ação desconhecida: ${step.action}`)
  }
})

test('pular etapa de ação salta/fechamento para tela coerente com a próxima etapa', () => {
  const byId = new Map(TOUR_STEPS.map(step => [step.id, step]))
  for (const step of TOUR_STEPS) {
    if (step.skipTo) {
      assert.ok(byId.has(step.skipTo), `${step.id} pula para etapa inexistente: ${step.skipTo}`)
      assert.equal(step.action, 'click', `${step.id} tem skipTo mas não é etapa de ação`)
      assert.ok(
        TOUR_STEPS.indexOf(byId.get(step.skipTo)) > TOUR_STEPS.indexOf(step),
        `${step.id} pula para trás: ${step.skipTo}`
      )
    }
    if (step.skipClick) assert.equal(step.action, 'click', `${step.id} tem skipClick mas não é etapa de ação`)
  }
  // Quem abre o modal e pula salta as etapas de dentro dele; quem deve fechar
  // o modal tem o Cancelar clicado de verdade ao pular.
  assert.equal(byId.get('new-transaction').skipTo, 'transaction-filter')
  assert.equal(byId.get('new-category').skipTo, 'invoices')
  assert.equal(byId.get('transaction-cancel').skipClick, '[data-tour="transaction-cancel"]')
  assert.equal(byId.get('category-cancel').skipClick, '[data-tour="category-cancel"]')
})

test('o tutorial ensina movimentação, categoria e faturas, e começa/termina centrado', () => {
  const ids = TOUR_STEPS.map(step => step.id)
  for (const expected of ['new-transaction', 'transaction-form', 'transaction-card', 'transaction-cancel', 'new-category', 'category-form', 'invoices']) {
    assert.ok(ids.includes(expected), `etapa obrigatória ausente: ${expected}`)
  }
  assert.equal(TOUR_STEPS[0].placement, 'center')
  assert.equal(TOUR_STEPS.at(-1).placement, 'center')
})
