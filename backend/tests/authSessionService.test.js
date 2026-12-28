import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createSession, validateSession, revokeSession, revokeAllUserSessions } from '../src/services/authSessionService.js'

const now = new Date('2026-12-24T12:00:00.000Z')

function mockDb(initial = null) {
  const state = { session: initial, createdData: null, findArgs: null, updateArgs: null }
  const db = {
    userSession: {
      async create({ data }) {
        state.createdData = data
        state.session = {
          id: 'session-1', ...data, revokedAt: null,
          createdAt: now
        }
        return state.session
      },
      async findUnique(args) {
        state.findArgs = args
        if (state.session?.tokenHash !== args.where.tokenHash) return null
        return Object.fromEntries(Object.keys(args.select).map(key => [key, state.session[key]]))
      },
      async updateMany(args) {
        state.updateArgs = args
        if (!state.session || state.session.tokenHash !== args.where.tokenHash || state.session.revokedAt != null) {
          return { count: 0 }
        }
        state.session.revokedAt = args.data.revokedAt
        return { count: 1 }
      }
    }
  }
  return { db, state }
}

test('creates a high entropy opaque token and persists only its SHA-256 hash', async () => {
  const { db, state } = mockDb()
  const { token, session } = await createSession({
    db, userId: 'user-1', expiresAt: new Date(now.getTime() + 60_000), now
  })

  assert.match(token, /^[A-Za-z0-9_-]{43}$/)
  assert.equal(Buffer.from(token, 'base64url').length, 32)
  assert.equal(state.createdData.tokenHash, createHash('sha256').update(token).digest('hex'))
  assert.equal(JSON.stringify(state.createdData).includes(token), false)
  assert.equal(session.userId, 'user-1')
  assert.equal('tokenHash' in session, false)
})

test('validates active tokens and rejects expired, revoked and malformed tokens', async () => {
  const { db, state } = mockDb()
  const { token } = await createSession({ db, userId: 'user-1', expiresAt: new Date(now.getTime() + 1000), now })
  assert.equal((await validateSession({ db, token, now })).userId, 'user-1')
  const validated = await validateSession({ db, token, now })
  assert.equal('tokenHash' in validated, false)
  assert.deepEqual(state.findArgs.select, {
    id: true, userId: true, expiresAt: true, revokedAt: true, createdAt: true
  })
  assert.equal(await validateSession({ db, token: 'bad token', now }), null)
  assert.equal(await validateSession({ db, token, now: new Date(now.getTime() + 1000) }), null)
  state.session.revokedAt = now
  assert.equal(await validateSession({ db, token, now }), null)
})

test('revokes a valid session without returning token material', async () => {
  const { db, state } = mockDb()
  const { token } = await createSession({ db, userId: 'user-1', expiresAt: new Date(now.getTime() + 1000), now })
  assert.equal(await revokeSession({ db, token, now }), true)
  assert.deepEqual(state.updateArgs.where, { tokenHash: createHash('sha256').update(token).digest('hex'), revokedAt: null })
  assert.equal(await validateSession({ db, token, now }), null)
  assert.equal(await revokeSession({ db, token: 'malformed', now }), false)
})

test('revokes every active session for one user without touching other users or expired sessions', async () => {
  const calls = []
  const db = { userSession: { async updateMany(args) { calls.push(args); return { count: 3 } } } }
  const revoked = await revokeAllUserSessions({ db, userId: 'user-1', now })
  assert.equal(revoked, 3)
  assert.deepEqual(calls[0], {
    where: { userId: 'user-1', revokedAt: null, expiresAt: { gt: now } },
    data: { revokedAt: now }
  })
  await assert.rejects(revokeAllUserSessions({ db, userId: '', now }), TypeError)
})

test('rejects invalid creation arguments and invalid clock values', async () => {
  const { db } = mockDb()
  await assert.rejects(createSession({ db, userId: '', expiresAt: new Date(now.getTime() + 1000), now }), TypeError)
  await assert.rejects(createSession({ db, userId: 'user-1', expiresAt: now, now }), RangeError)
  await assert.rejects(createSession({ db, userId: 'user-1', expiresAt: new Date(NaN), now }), TypeError)
  await assert.rejects(validateSession({ db, token: 'x', now: 'invalid' }), TypeError)
})
