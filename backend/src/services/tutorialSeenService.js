import { prisma } from '../lib/prisma.js'
import { assertActor } from '../lib/scoping.js'

/**
 * Marca o tutorial interativo como visto na conta do usuário (persistido no
 * servidor, vale em qualquer navegador/dispositivo). Idempotente: a primeira
 * marcação é preservada nas chamadas seguintes.
 */
export async function markTutorialSeen(userId, { db = prisma, now = new Date() } = {}) {
  assertActor({ userId })
  await db.user.updateMany({
    where: { id: userId, tutorialSeenAt: null },
    data: { tutorialSeenAt: now }
  })
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { tutorialSeenAt: true }
  })
  return user?.tutorialSeenAt ?? null
}
