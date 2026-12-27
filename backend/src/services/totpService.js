import { createCipheriv, createDecipheriv, createHmac, createHash, randomBytes, timingSafeEqual } from 'node:crypto'

const PERIOD_SECONDS = 30
const CODE_DIGITS = 6
const CHALLENGE_TTL_MS = 5 * 60_000

function encryptionKey(env = process.env) {
  const raw = env.TOTP_ENCRYPTION_KEY || ''
  if (!/^[a-f\d]{64}$/i.test(raw)) {
    const error = new Error('TOTP_ENCRYPTION_KEY deve conter 64 caracteres hexadecimais.')
    error.code = 'TOTP_KEY_NOT_CONFIGURED'
    throw error
  }
  return Buffer.from(raw, 'hex')
}

export async function assertTotpEncryptionConfig({ db, env = process.env } = {}) {
  const configured = env.TOTP_ENCRYPTION_KEY || ''
  if (configured) encryptionKey(env)
  const activeAccounts = await db.user.count({ where: { totpEnabledAt: { not: null } } })
  if (activeAccounts && !configured) {
    const error = new Error('TOTP_ENCRYPTION_KEY is required while accounts have two-factor authentication enabled.')
    error.code = 'TOTP_KEY_REQUIRED_FOR_ACTIVE_ACCOUNTS'
    throw error
  }
}

function encodeBase32(buffer) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  let bits = 0
  let value = 0
  let output = ''
  for (const byte of buffer) {
    value = (value << 8) | byte
    bits += 8
    while (bits >= 5) {
      output += alphabet[(value >>> (bits - 5)) & 31]
      bits -= 5
    }
  }
  if (bits) output += alphabet[(value << (5 - bits)) & 31]
  return output
}

function decodeBase32(text) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  let bits = 0
  let value = 0
  const bytes = []
  for (const char of text.replace(/=+$/g, '').toUpperCase()) {
    const index = alphabet.indexOf(char)
    if (index < 0) throw new Error('Invalid stored TOTP secret')
    value = (value << 5) | index
    bits += 5
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255)
      bits -= 8
    }
  }
  return Buffer.from(bytes)
}

function encryptSecret(secret) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv)
  const encrypted = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()])
  return [iv, cipher.getAuthTag(), encrypted].map(part => part.toString('base64url')).join('.')
}

function decryptSecret(value) {
  const [ivText, tagText, encryptedText] = String(value || '').split('.')
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), Buffer.from(ivText, 'base64url'))
  decipher.setAuthTag(Buffer.from(tagText, 'base64url'))
  return Buffer.concat([decipher.update(Buffer.from(encryptedText, 'base64url')), decipher.final()]).toString('utf8')
}

function codeFor(secret, step) {
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(step))
  const digest = createHmac('sha1', decodeBase32(secret)).update(counter).digest()
  const offset = digest[digest.length - 1] & 15
  const binary = digest.readUInt32BE(offset) & 0x7fffffff
  return String(binary % (10 ** CODE_DIGITS)).padStart(CODE_DIGITS, '0')
}

function normalizeRecoveryCode(code) {
  return typeof code === 'string' ? code.replace(/-/g, '').toLowerCase() : ''
}

function hashRecoveryCode(code) {
  return createHash('sha256').update(normalizeRecoveryCode(code)).digest('hex')
}

function makeRecoveryCodes() {
  return Array.from({ length: 10 }, () => randomBytes(8).toString('hex').toUpperCase().match(/.{4}/g).join('-'))
}

export function matchingTotpStep(secret, code, now = Date.now()) {
  if (typeof code !== 'string' || !/^\d{6}$/.test(code)) return null
  const current = Math.floor(now / 1000 / PERIOD_SECONDS)
  for (const step of [current - 1, current, current + 1]) {
    const expected = Buffer.from(codeFor(secret, step))
    const actual = Buffer.from(code)
    if (timingSafeEqual(expected, actual)) return step
  }
  return null
}

export async function beginTotpEnrollment({ db, userId, issuer = 'NX Finance' }) {
  const user = await db.user.findUnique({ where: { id: userId }, select: { email: true, totpEnabledAt: true } })
  if (!user) throw new Error('Conta não encontrada.')
  if (user.totpEnabledAt) {
    const error = new Error('A verificação em duas etapas já está ativada.')
    error.code = 'TOTP_ALREADY_ENABLED'
    throw error
  }
  const secret = encodeBase32(randomBytes(20))
  await db.user.update({ where: { id: userId }, data: { totpSecretEncrypted: encryptSecret(secret) } })
  const label = encodeURIComponent(user.email || userId)
  const uri = `otpauth://totp/${encodeURIComponent(issuer)}:${label}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=${PERIOD_SECONDS}`
  return { secret, uri }
}

export async function confirmTotpEnrollment({ db, userId, code }) {
  const user = await db.user.findUnique({ where: { id: userId }, select: { totpSecretEncrypted: true, totpEnabledAt: true } })
  if (!user?.totpSecretEncrypted || user.totpEnabledAt) return false
  const step = matchingTotpStep(decryptSecret(user.totpSecretEncrypted), code)
  if (step == null) return false
  const recoveryCodes = makeRecoveryCodes()
  const result = await db.user.updateMany({
    where: { id: userId, totpEnabledAt: null },
    data: {
      totpEnabledAt: new Date(),
      totpLastUsedStep: BigInt(step),
      totpRecoveryCodeHashes: recoveryCodes.map(hashRecoveryCode)
    }
  })
  return result.count === 1 ? { recoveryCodes } : false
}

export async function disableTotp({ db, userId, code }) {
  const user = await db.user.findUnique({ where: { id: userId }, select: { totpSecretEncrypted: true, totpEnabledAt: true } })
  if (!user?.totpEnabledAt || !user.totpSecretEncrypted) return false
  const step = matchingTotpStep(decryptSecret(user.totpSecretEncrypted), code)
  if (step == null) return false
  const result = await db.user.updateMany({
    where: { id: userId, totpEnabledAt: { not: null } },
    data: { totpEnabledAt: null, totpSecretEncrypted: null, totpLastUsedStep: null, totpRecoveryCodeHashes: [] }
  })
  return result.count === 1
}

export async function verifyUserTotp({ db, userId, code, now = new Date() }) {
  return db.$transaction(async tx => {
    const user = await tx.user.findUnique({ where: { id: userId }, select: { totpSecretEncrypted: true, totpEnabledAt: true, totpLastUsedStep: true } })
    if (!user?.totpEnabledAt || !user.totpSecretEncrypted) return false
    const step = matchingTotpStep(decryptSecret(user.totpSecretEncrypted), code, now.getTime())
    if (step == null || (user.totpLastUsedStep != null && BigInt(step) <= user.totpLastUsedStep)) return false
    const updated = await tx.user.updateMany({ where: { id: userId, totpLastUsedStep: user.totpLastUsedStep }, data: { totpLastUsedStep: BigInt(step) } })
    return updated.count === 1
  })
}

export async function issueTotpChallenge({ db, userId }) {
  const token = randomBytes(32).toString('base64url')
  const tokenHash = createHash('sha256').update(token).digest('hex')
  const expiresAt = new Date(Date.now() + CHALLENGE_TTL_MS)
  await db.authToken.create({ data: { userId, tokenHash, type: 'totp_challenge', expiresAt } })
  return { token, expiresAt }
}

export async function completeTotpChallenge({ db, token, code, now = new Date() }) {
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null
  const tokenHash = createHash('sha256').update(token).digest('hex')
  return db.$transaction(async tx => {
    const challenge = await tx.authToken.findUnique({ where: { tokenHash } })
    if (!challenge || challenge.type !== 'totp_challenge' || challenge.consumedAt || challenge.expiresAt <= now) return null
    const user = await tx.user.findUnique({
      where: { id: challenge.userId },
      select: { totpSecretEncrypted: true, totpEnabledAt: true, totpLastUsedStep: true, totpRecoveryCodeHashes: true }
    })
    if (!user?.totpEnabledAt || !user.totpSecretEncrypted) return null
    const step = matchingTotpStep(decryptSecret(user.totpSecretEncrypted), code, now.getTime())
    const recoveryHash = step == null ? hashRecoveryCode(code) : null
    if (step == null && !user.totpRecoveryCodeHashes.includes(recoveryHash)) return null
    if (step != null && user.totpLastUsedStep != null && BigInt(step) <= user.totpLastUsedStep) return null
    const consumed = await tx.authToken.updateMany({ where: { id: challenge.id, consumedAt: null, expiresAt: { gt: now } }, data: { consumedAt: now } })
    if (!consumed.count) return null
    const updated = await tx.user.updateMany({
      where: {
        id: challenge.userId,
        totpLastUsedStep: user.totpLastUsedStep,
        ...(recoveryHash ? { totpRecoveryCodeHashes: { has: recoveryHash } } : {})
      },
      data: recoveryHash
        ? { totpRecoveryCodeHashes: user.totpRecoveryCodeHashes.filter(value => value !== recoveryHash) }
        : { totpLastUsedStep: BigInt(step) }
    })
    if (!updated.count) return null
    return challenge.userId
  })
}

