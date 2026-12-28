import { createHash } from 'node:crypto'
import { prisma } from '../lib/prisma.js'

const WINDOW_MS = 20 * 60_000
const MAX_DELAY_MS = 8_000

function accountKey(email) {
  const normalized = String(email || '').trim().toLowerCase()
  return createHash('sha256').update(`auth-account:${normalized}`).digest('hex')
}

export async function recordFailedLogin({ email, db = prisma, now = new Date() } = {}) {
  if (typeof email !== 'string' || !email.trim()) throw new TypeError('email must be a non-empty string')
  const key = accountKey(email)
  const resetAt = new Date(now.getTime() + WINDOW_MS)
  const [bucket] = await db.$queryRaw`
    INSERT INTO "RateLimitBucket" ("key", "count", "resetAt")
    VALUES (${key}, 1, ${resetAt})
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE WHEN "RateLimitBucket"."resetAt" <= ${now}
        THEN 1 ELSE "RateLimitBucket"."count" + 1 END,
      "resetAt" = CASE WHEN "RateLimitBucket"."resetAt" <= ${now}
        THEN EXCLUDED."resetAt" ELSE "RateLimitBucket"."resetAt" END
    RETURNING "count"
  `
  const exponent = Math.min(5, Math.max(0, Number(bucket?.count || 1) - 1))
  return Math.min(MAX_DELAY_MS, 250 * (2 ** exponent))
}

export async function clearFailedLogins({ email, db = prisma } = {}) {
  if (typeof email !== 'string' || !email.trim()) return
  await db.rateLimitBucket.deleteMany({ where: { key: accountKey(email) } })
}

export const loginAttemptPolicy = Object.freeze({ windowMs: WINDOW_MS, maxDelayMs: MAX_DELAY_MS })
