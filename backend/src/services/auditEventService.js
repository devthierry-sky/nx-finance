import { logger } from '../lib/logger.js'
import { prisma } from '../lib/prisma.js'
import { assertActor } from '../lib/scoping.js'

const AUDIT_EVENT_RETENTION_MS = 30 * 60 * 1000

export async function pruneExpiredAuditEvents(db = prisma, maxAgeMs = AUDIT_EVENT_RETENTION_MS, now = Date.now()) {
  if (typeof db?.auditEvent?.deleteMany !== 'function') return
  const cutoff = new Date(now - maxAgeMs)
  try {
    await db.auditEvent.deleteMany({ where: { createdAt: { lt: cutoff } } })
  } catch (error) {
    logger.error({ err: error }, 'Could not prune expired audit events')
  }
}

export async function recordAuditEvent(userId, action, metadata = {}, db = prisma) {
  if (!userId || !action) return
  try {
    await db.auditEvent.create({ data: { userId, action, metadata } })
  } catch (error) {
    logger.error({ err: error, action }, 'Could not persist audit event')
  }
}

export async function listAuditEvents(actor, limit = 100, db = prisma) {
  assertActor(actor)
  await pruneExpiredAuditEvents(db)
  const events = await db.auditEvent.findMany({
    where: { userId: actor.userId },
    orderBy: { createdAt: 'desc' },
    take: Math.min(100, Math.max(1, Number(limit) || 100))
  })
  return events.map(({ metadata, ...event }) => ({ ...event, metadata: metadata || {} }))
}
