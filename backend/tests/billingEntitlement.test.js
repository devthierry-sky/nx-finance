import { test } from 'node:test'
import assert from 'node:assert/strict'
import { hasEntitlement } from '../src/services/billingService.js'

const actor = { userId: 'user-1' }
const activeSubscription = {
  plan: 'profissional',
  status: 'active',
  currentPeriodEnd: new Date(Date.now() + 60_000)
}
const db = { subscription: { findFirst: async () => activeSubscription } }

test('entitlement rejects unknown requested plans instead of treating them as basic', async () => {
  assert.equal(await hasEntitlement(actor, 'inexistente', db), false)
})

test('entitlement rejects subscriptions with an unknown stored plan', async () => {
  const invalidDb = { subscription: { findFirst: async () => ({ ...activeSubscription, plan: 'inexistente' }) } }
  assert.equal(await hasEntitlement(actor, 'basico', invalidDb), false)
})

test('entitlement keeps valid plan hierarchy behavior', async () => {
  assert.equal(await hasEntitlement(actor, 'profissional', db), true)
  assert.equal(await hasEntitlement(actor, 'vitalicio', db), false)
})
