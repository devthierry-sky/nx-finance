import { logger } from '../lib/logger.js'
import { prisma } from '../lib/prisma.js'
import { assertActor } from '../lib/scoping.js'

export async function recordAuditEvent(userId, action, metadata = {}) {
  if (!userId || !action) return
  try {
    await prisma.auditEvent.create({ data: { userId, action, metadata } })
  } catch (error) {
    logger.error({ err: error, action }, 'Could not persist audit event')
  }
}

export async function listAuditEvents(actor, limit = 100) {
  assertActor(actor)
  const events = await prisma.auditEvent.findMany({
    where: { userId: actor.userId },
    orderBy: { createdAt: 'desc' },
    take: Math.min(100, Math.max(1, Number(limit) || 100))
  })
  return events.map(({ metadata, ...event }) => ({ ...event, metadata: metadata || {} }))
}
