import { createHash, timingSafeEqual } from 'node:crypto'
import { prisma } from '../lib/prisma.js'

const LOOPBACK_ADDRESSES = new Set([
  '127.0.0.1',
  '::1',
  '::ffff:127.0.0.1'
])

export function isLoopbackRequest(req) {
  const address = req.socket?.remoteAddress || ''
  return LOOPBACK_ADDRESSES.has(address)
}

/**
 * Operações administrativas exigem um header customizado (que força
 * preflight no navegador) e, por padrão, origem loopback.
 */
export function requireMaintenanceAccess(req, res, next) {
  if (req.get('x-monevo-admin') !== 'true') {
    return res.status(403).json({
      error: 'Operação administrativa não autorizada.'
    })
  }

  const allowRemote = process.env.MAINTENANCE_ALLOW_REMOTE === 'true'
  if (!allowRemote) {
    if (!isLoopbackRequest(req)) {
      return res.status(403).json({
        error: 'Operação administrativa permitida apenas a partir do próprio computador.'
      })
    }
    return next()
  }

  const expectedToken = process.env.MAINTENANCE_ADMIN_TOKEN
  const providedToken = req.get('x-monevo-admin-token')
  if (!expectedToken || !providedToken) {
    return res.status(403).json({ error: 'Operação administrativa não autorizada.' })
  }

  const expected = Buffer.from(expectedToken, 'utf8')
  const provided = Buffer.from(providedToken, 'utf8')
  if (expected.length !== provided.length || !timingSafeEqual(expected, provided)) {
    return res.status(403).json({ error: 'Operação administrativa não autorizada.' })
  }

  return next()
}

/**
 * Rate limit local para tráfego geral. Operações sensíveis usam o contador
 * compartilhado no PostgreSQL, que também funciona entre processos.
 */
export function createRateLimiter({ windowMs = 60000, max = 100 } = {}) {
  const hits = new Map()

  return (req, res, next) => {
    const now = Date.now()
    const key = req.ip || req.socket?.remoteAddress || 'unknown'
    const entry = hits.get(key)

    if (!entry || entry.resetAt <= now) {
      hits.set(key, { count: 1, resetAt: now + windowMs })

      if (hits.size > 1000) {
        for (const [address, value] of hits) {
          if (value.resetAt <= now) hits.delete(address)
        }
      }

      return next()
    }

    entry.count += 1

    if (entry.count > max) {
      res.set('Retry-After', String(Math.ceil((entry.resetAt - now) / 1000)))
      return res.status(429).json({
        error: 'Muitas requisições. Tente novamente em instantes.'
      })
    }

    return next()
  }
}

let dbLimiterCleanupCounter = 0
export function createDatabaseRateLimiter({ windowMs = 60_000, max = 10, namespace = 'default', db = prisma } = {}) {
  if (!Number.isFinite(windowMs) || windowMs < 1 || !Number.isInteger(max) || max < 1) {
    throw new RangeError('Invalid database rate limiter configuration')
  }
  return async (req, res, next) => {
    const now = new Date()
    const address = req.ip || req.socket?.remoteAddress || 'unknown'
    const key = createHash('sha256').update(`${namespace}:${address}`).digest('hex')
    try {
      const [bucket] = await db.$queryRaw`
        INSERT INTO "RateLimitBucket" ("key", "count", "resetAt")
        VALUES (${key}, 1, ${new Date(now.getTime() + windowMs)})
        ON CONFLICT ("key") DO UPDATE SET
          "count" = CASE WHEN "RateLimitBucket"."resetAt" <= ${now}
            THEN 1 ELSE "RateLimitBucket"."count" + 1 END,
          "resetAt" = CASE WHEN "RateLimitBucket"."resetAt" <= ${now}
            THEN EXCLUDED."resetAt" ELSE "RateLimitBucket"."resetAt" END
        RETURNING "count", "resetAt"
      `
      if (++dbLimiterCleanupCounter % 200 === 0) {
        await db.rateLimitBucket.deleteMany({ where: { resetAt: { lt: now } } })
      }
      if (bucket.count > max) {
        res.set('Retry-After', String(Math.max(1, Math.ceil((bucket.resetAt.getTime() - now.getTime()) / 1000))))
        return res.status(429).json({ error: 'Muitas requisições. Tente novamente em instantes.' })
      }
      return next()
    } catch (error) { return next(error) }
  }
}

export function securityHeaders(req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('X-Frame-Options', 'DENY')
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader('Cache-Control', 'no-store')
  // A API responde JSON (o front-end é servido separadamente); a CSP é
  // restritiva por padrão e só libera fontes do Google Fonts usadas pelo CSS.
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"
  )
  if (process.env.NODE_ENV === 'production') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains')
  }
  next()
}
