import crypto from 'node:crypto'
import { prisma } from './prisma.js'

function lockKeyToBigInt(name) {
  const digest = crypto.createHash('sha256').update(String(name)).digest()
  return digest.readBigInt64BE(0)
}

/**
 * Executa um job agendado protegido por advisory lock do PostgreSQL,
 * evitando execucao duplicada quando a API rodar com multiplas replicas.
 */
export async function withAdvisoryLock(lockName, fn, db = prisma) {
  const lockId = lockKeyToBigInt(lockName)
  const [row] = await db.$queryRaw`SELECT pg_try_advisory_lock(${lockId}) AS acquired`
  if (!row?.acquired) {
    return { skipped: true, reason: 'lock_held' }
  }
  try {
    const result = await fn()
    return { skipped: false, result }
  } finally {
    await db.$queryRaw`SELECT pg_advisory_unlock(${lockId})`
  }
}
