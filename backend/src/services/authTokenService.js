import { createHash, randomBytes } from 'node:crypto'
import { hashPassword } from './passwordAuthService.js'

const TOKEN_TTL_MS = {
  verify_email: 24 * 60 * 60 * 1000,
  password_reset: 60 * 60 * 1000
}

function tokenHash(token) {
  return createHash('sha256').update(token).digest('hex')
}

function emailConfig(env = process.env) {
  const apiKey = env.RESEND_API_KEY
  const from = env.RESEND_FROM_EMAIL
  const appOrigin = env.APP_ORIGIN || (env.NODE_ENV === 'production' ? '' : 'http://localhost:5173')
  if (!apiKey || !from || !appOrigin) {
    const error = new Error('Envio de e-mail não está configurado.')
    error.statusCode = 503
    error.code = 'EMAIL_NOT_CONFIGURED'
    throw error
  }
  return { apiKey, from, appOrigin: appOrigin.replace(/\/+$/, '') }
}

async function sendEmail({ to, subject, html, idempotencyKey }, env = process.env) {
  const { apiKey, from } = emailConfig(env)
  let response
  try {
    response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': idempotencyKey
      },
      body: JSON.stringify({ from, to: [to], subject, html })
    })
  } catch {
    const error = new Error('Não foi possível enviar o e-mail agora.')
    error.statusCode = 502
    error.code = 'EMAIL_DELIVERY_FAILED'
    throw error
  }
  if (!response.ok) {
    const error = new Error('O serviço de e-mail recusou a mensagem.')
    error.statusCode = 502
    error.code = 'EMAIL_DELIVERY_FAILED'
    throw error
  }
}

async function createToken({ db, userId, email, type, env = process.env, now = new Date() }) {
  const token = randomBytes(32).toString('base64url')
  const hashed = tokenHash(token)
  const appOrigin = emailConfig(env).appOrigin
  const link = type === 'verify_email'
    ? `${appOrigin}/entrar?verifyEmail=${encodeURIComponent(token)}`
    : `${appOrigin}/entrar?resetToken=${encodeURIComponent(token)}`
  const subject = type === 'verify_email' ? 'Confirme seu e-mail no NX Finance' : 'Redefina sua senha do NX Finance'
  const action = type === 'verify_email' ? 'Confirmar e-mail' : 'Criar nova senha'
  const intro = type === 'verify_email'
    ? 'Confirme que este endereço de e-mail pertence a você.'
    : 'Recebemos uma solicitação para redefinir a senha da sua conta.'

  const recent = await db.authToken.findFirst({
    where: { userId, type, createdAt: { gt: new Date(now.getTime() - 2 * 60 * 1000) } },
    select: { id: true }
  })
  if (recent) return false
  await db.authToken.deleteMany({ where: { expiresAt: { lt: now } } })
  await db.authToken.deleteMany({ where: { userId, type, consumedAt: null } })
  await db.authToken.create({
    data: {
      userId,
      tokenHash: hashed,
      type,
      expiresAt: new Date(now.getTime() + TOKEN_TTL_MS[type])
    }
  })

  try {
    await sendEmail({
      to: email,
      subject,
      idempotencyKey: hashed,
      html: `<main style="font-family:Arial,sans-serif;line-height:1.6;color:#17212b"><h1>NX Finance</h1><p>${intro}</p><p><a href="${link}" style="display:inline-block;padding:12px 18px;background:#142a3b;color:#fff;text-decoration:none;border-radius:8px">${action}</a></p><p>O link expira em ${type === 'verify_email' ? '24 horas' : '1 hora'}. Se você não fez esta solicitação, ignore esta mensagem.</p></main>`
    }, env)
  } catch (error) {
    await db.authToken.deleteMany({ where: { tokenHash: hashed } }).catch(() => {})
    throw error
  }
}

export function isEmailVerificationRequired(env = process.env) {
  return env.REQUIRE_VERIFIED_EMAIL === 'true'
}

export async function sendVerificationEmail({ db, user, env = process.env }) {
  if (!user?.id || !user.email) return
  if (user.emailVerifiedAt) return
  return createToken({ db, userId: user.id, email: user.email, type: 'verify_email', env })
}

export async function requestEmailVerification({ db, email, env = process.env }) {
  emailConfig(env)
  const user = await db.user.findUnique({ where: { email: email.toLowerCase() } })
  if (user && !user.emailVerifiedAt) await sendVerificationEmail({ db, user, env })
}

export async function verifyEmail({ db, token, now = new Date() }) {
  if (typeof token !== 'string' || token.length > 256) return false
  const hashed = tokenHash(token)
  return db.$transaction(async tx => {
    const authToken = await tx.authToken.findFirst({
      where: { tokenHash: hashed, type: 'verify_email', consumedAt: null, expiresAt: { gt: now } }
    })
    if (!authToken) return false
    const consumed = await tx.authToken.updateMany({
      where: { id: authToken.id, consumedAt: null, expiresAt: { gt: now } },
      data: { consumedAt: now }
    })
    if (consumed.count !== 1) return false
    await tx.user.update({ where: { id: authToken.userId }, data: { emailVerifiedAt: now } })
    return true
  })
}

export async function requestPasswordReset({ db, email, env = process.env }) {
  emailConfig(env)
  const user = await db.user.findUnique({ where: { email: email.toLowerCase() } })
  if (user?.passwordHash) {
    await createToken({ db, userId: user.id, email: user.email, type: 'password_reset', env })
  }
}

export async function resetPassword({ db, token, password, now = new Date() }) {
  if (typeof token !== 'string' || token.length > 256) return false
  const hashed = tokenHash(token)
  const candidate = await db.authToken.findFirst({
    where: { tokenHash: hashed, type: 'password_reset', consumedAt: null, expiresAt: { gt: now } },
    select: { id: true }
  })
  if (!candidate) return false
  const passwordHash = await hashPassword(password)
  return db.$transaction(async tx => {
    const authToken = await tx.authToken.findFirst({
      where: { tokenHash: hashed, type: 'password_reset', consumedAt: null, expiresAt: { gt: now } }
    })
    if (!authToken) return false
    const consumed = await tx.authToken.updateMany({
      where: { id: authToken.id, consumedAt: null, expiresAt: { gt: now } },
      data: { consumedAt: now }
    })
    if (consumed.count !== 1) return false
    await tx.user.update({ where: { id: authToken.userId }, data: { passwordHash } })
    await tx.userSession.updateMany({
      where: { userId: authToken.userId, revokedAt: null },
      data: { revokedAt: now }
    })
    await tx.authToken.deleteMany({ where: { userId: authToken.userId, type: 'password_reset', consumedAt: null } })
    return true
  })
}
