import { createHash, randomBytes } from 'node:crypto'

const TOKEN_BYTES = 32
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/

function requireDb(db) {
  if (!db?.userSession) throw new TypeError('db.userSession is required')
}

function validDate(value, name) {
  if (!(value instanceof Date) || !Number.isFinite(value.getTime())) {
    throw new TypeError(`${name} must be a valid Date`)
  }
}

function hashToken(token) {
  return createHash('sha256').update(token, 'utf8').digest('hex')
}

function isTokenFormatValid(token) {
  return typeof token === 'string' && TOKEN_PATTERN.test(token)
}

/**
 * Create an opaque session for an identity the caller has already verified.
 * The caller must not issue a session until identity verification is complete.
 * The raw token is returned once and is never persisted.
 */
export async function createSession({ db, userId, expiresAt, now = new Date() } = {}) {
  requireDb(db)
  if (typeof userId !== 'string' || userId.trim() === '') {
    throw new TypeError('userId must be a non-empty string')
  }
  validDate(expiresAt, 'expiresAt')
  validDate(now, 'now')
  if (expiresAt.getTime() <= now.getTime()) {
    throw new RangeError('expiresAt must be in the future')
  }

  const token = randomBytes(TOKEN_BYTES).toString('base64url')
  const session = await db.userSession.create({
    data: { userId, tokenHash: hashToken(token), expiresAt }
  })

  return {
    token,
    session: {
      id: session.id,
      userId: session.userId,
      expiresAt: session.expiresAt,
      revokedAt: session.revokedAt,
      createdAt: session.createdAt
    }
  }
}

/** Return the active session matching the token, or null for invalid/inactive tokens. */
export async function validateSession({ db, token, now = new Date() } = {}) {
  requireDb(db)
  validDate(now, 'now')
  if (!isTokenFormatValid(token)) return null

  const session = await db.userSession.findUnique({
    where: { tokenHash: hashToken(token) },
    select: { id: true, userId: true, expiresAt: true, revokedAt: true, createdAt: true }
  })
  if (!session || session.revokedAt != null || !(session.expiresAt instanceof Date) ||
      session.expiresAt.getTime() <= now.getTime()) {
    return null
  }
  return session
}

/** Revoke a session by token without returning or logging the token. */
export async function revokeSession({ db, token, now = new Date() } = {}) {
  requireDb(db)
  validDate(now, 'now')
  if (!isTokenFormatValid(token)) return false

  const result = await db.userSession.updateMany({
    where: { tokenHash: hashToken(token), revokedAt: null },
    data: { revokedAt: now }
  })
  return result.count > 0
}

export async function listUserSessions({ db, userId, now = new Date() } = {}) {
  requireDb(db)
  if (typeof userId !== 'string' || !userId) throw new TypeError('userId must be a non-empty string')
  validDate(now, 'now')
  return db.userSession.findMany({
    where: { userId, revokedAt: null, expiresAt: { gt: now } },
    select: { id: true, createdAt: true, expiresAt: true },
    orderBy: { createdAt: 'desc' }
  })
}

export async function revokeSessionById({ db, userId, sessionId, now = new Date() } = {}) {
  requireDb(db)
  if (typeof userId !== 'string' || !userId || typeof sessionId !== 'string' || !sessionId) return false
  validDate(now, 'now')
  const result = await db.userSession.updateMany({
    where: { id: sessionId, userId, revokedAt: null }, data: { revokedAt: now }
  })
  return result.count > 0
}

export async function revokeAllUserSessions({ db, userId, now = new Date() } = {}) {
  requireDb(db)
  if (typeof userId !== 'string' || !userId) throw new TypeError('userId must be a non-empty string')
  validDate(now, 'now')
  const result = await db.userSession.updateMany({
    where: { userId, revokedAt: null, expiresAt: { gt: now } },
    data: { revokedAt: now }
  })
  return result.count
}
