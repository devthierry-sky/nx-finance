import { test } from 'node:test'
import assert from 'node:assert/strict'
import { markTutorialSeen } from '../src/services/tutorialSeenService.js'

test('markTutorialSeen grava a primeira vez e preserva o registro existente', async () => {
  const now = new Date('2026-12-28T12:00:00.000Z')
  const calls = []
  let stored = null
  const db = {
    user: {
      updateMany: async args => {
        calls.push(args)
        if (stored) return { count: 0 }
        stored = args.data.tutorialSeenAt
        return { count: 1 }
      },
      findUnique: async () => ({ tutorialSeenAt: stored })
    }
  }

  assert.deepEqual(await markTutorialSeen('user-1', { db, now }), now)
  assert.deepEqual(calls[0], {
    where: { id: 'user-1', tutorialSeenAt: null },
    data: { tutorialSeenAt: now }
  })

  // Segunda chamada (outro navegador, mesma conta): não sobrescreve a primeira.
  assert.deepEqual(await markTutorialSeen('user-1', { db, now: new Date('2027-01-01T00:00:00.000Z') }), now)
  assert.equal(calls.length, 2)
})
