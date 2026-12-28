import { test } from 'node:test'
import assert from 'node:assert/strict'
import { recordAuditEvent, listAuditEvents } from '../src/services/auditEventService.js'

test('records audit actions with metadata without changing the payload', async () => {
  let stored
  const db = { auditEvent: { async create({ data }) { stored = data } } }
  await recordAuditEvent('user-1', 'transaction.created', { transactionId: 'tx-1' }, db)
  assert.deepEqual(stored, { userId: 'user-1', action: 'transaction.created', metadata: { transactionId: 'tx-1' } })
})

test('lists audit history scoped to the actor and normalizes missing metadata', async () => {
  let query
  const events = [{ id: 'event-1', userId: 'user-1', action: 'goal.updated', metadata: null, createdAt: new Date() }]
  const db = { auditEvent: { async findMany(args) { query = args; return events } } }
  const result = await listAuditEvents({ userId: 'user-1' }, 30, db)
  assert.equal(query.where.userId, 'user-1')
  assert.equal(query.take, 30)
  assert.deepEqual(result[0].metadata, {})
  await assert.rejects(listAuditEvents(null, 10, db), { code: 'UNAUTHENTICATED' })
})
