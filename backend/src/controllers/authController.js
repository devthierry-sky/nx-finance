import { logger } from '../lib/logger.js'
import { createHash, randomBytes } from 'node:crypto'

import { prisma } from '../lib/prisma.js'
import { createSession, revokeSession, listUserSessions, revokeSessionById, revokeAllUserSessions } from '../services/authSessionService.js'
import { findOrCreateUserByExternalIdentity } from '../services/authIdentityService.js'
import { hashPassword, verifyPassword } from '../services/passwordAuthService.js'
import {
  isEmailVerificationRequired,
  requestEmailVerification as requestVerificationByEmail,
  requestPasswordReset,
  resetPassword,
  sendVerificationEmail,
  verifyEmail
} from '../services/authTokenService.js'
import { deleteAccount } from '../services/accountService.js'
import { OidcProviderAdapter, createOidcTx, serializeOidcTx, deserializeOidcTx, OIDC_TX_COOKIE } from '../services/oidcAdapter.js'
import { clearSessionCookie, parseCookies, sessionCookie } from '../middleware/auth.js'
import { z } from 'zod'
import { beginTotpEnrollment, confirmTotpEnrollment, disableTotp, issueTotpChallenge, completeTotpChallenge } from '../services/totpService.js'
import { recordAuditEvent } from '../services/auditEventService.js'
import { clearFailedLogins, recordFailedLogin } from '../services/loginAttemptService.js'
import { markTutorialSeen } from '../services/tutorialSeenService.js'

const SESSION_TTL_DAYS = 7
const credentialsSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(12).max(128)
})
const registerSchema = credentialsSchema.extend({
  name: z.string().trim().min(2).max(80)
})
const emailSchema = z.object({ email: z.string().trim().email().max(254) })
const resetSchema = z.object({ token: z.string().min(32).max(256), password: z.string().min(12).max(128) })
const totpCodeSchema = z.object({ code: z.string().regex(/^(?:\d{6}|[a-f\d]{4}(?:-[a-f\d]{4}){3})$/i) })

function totpChallengeCookie(token, expiresAt) {
  return `nx_totp_challenge=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/api/auth/totp/challenge;${process.env.NODE_ENV === 'production' ? ' Secure;' : ''} Expires=${expiresAt.toUTCString()}`
}
function clearTotpChallengeCookie() {
  return `nx_totp_challenge=; HttpOnly; SameSite=Lax; Path=/api/auth/totp/challenge; Max-Age=0;${process.env.NODE_ENV === 'production' ? ' Secure;' : ''}`
}

async function requireTotpChallenge(res, userId) {
  const challenge = await issueTotpChallenge({ db: prisma, userId })
  res.setHeader('Set-Cookie', totpChallengeCookie(challenge.token, challenge.expiresAt))
  return res.status(202).json({ success: true, mfaRequired: true })
}

function issueSession(res, userId) {
  const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000)
  return createSession({ db: prisma, userId, expiresAt }).then(({ token }) => {
    res.setHeader('Set-Cookie', sessionCookie(token, expiresAt))
  })
}

function validateCredentials(req, res) {
  const parsed = credentialsSchema.safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({
      error: 'Informe um e-mail válido e uma senha entre 12 e 128 caracteres.',
      code: 'INVALID_CREDENTIALS'
    })
    return null
  }
  return { ...parsed.data, email: parsed.data.email.toLowerCase() }
}

function validateRegister(req, res) {
  const parsed = registerSchema.safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({
      error: 'Informe seu nome (2 a 80 caracteres), um e-mail válido e uma senha entre 12 e 128 caracteres.',
      code: 'INVALID_CREDENTIALS'
    })
    return null
  }
  return {
    ...parsed.data,
    email: parsed.data.email.toLowerCase(),
    name: parsed.data.name.replace(/\s+/g, ' ')
  }
}

export async function register(req, res, next) {
  const credentials = validateRegister(req, res)
  if (!credentials) return

  try {
    const passwordHash = await hashPassword(credentials.password)
    const user = await prisma.user.create({
      data: { name: credentials.name, email: credentials.email, passwordHash }
    })
    if (isEmailVerificationRequired()) {
      await sendVerificationEmail({ db: prisma, user })
      await recordAuditEvent(user.id, 'auth.registered')
      return res.status(201).json({ success: true, authenticated: false, verificationRequired: true })
    }
    await issueSession(res, user.id)
    await recordAuditEvent(user.id, 'auth.registered')
    return res.status(201).json({ success: true, authenticated: true })
  } catch (error) {
    if (error?.code === 'P2002') {
      return res.status(409).json({
        error: 'Este e-mail já possui uma conta. Entre ou continue com Google.',
        code: 'EMAIL_ALREADY_REGISTERED'
      })
    }
    return next(error)
  }
}

export async function passwordLogin(req, res, next) {
  const credentials = validateCredentials(req, res)
  if (!credentials) return

  try {
    const user = await prisma.user.findUnique({
      where: { email: credentials.email },
      select: { id: true, passwordHash: true, emailVerifiedAt: true, totpEnabledAt: true }
    })
    const valid = await verifyPassword(credentials.password, user?.passwordHash)
    if (!user || !valid) {
      const delayMs = await recordFailedLogin({ email: credentials.email })
      await new Promise(resolve => setTimeout(resolve, delayMs))
      return res.status(401).json({ error: 'E-mail ou senha incorretos.', code: 'INVALID_LOGIN' })
    }
    await clearFailedLogins({ email: credentials.email })
    if (isEmailVerificationRequired() && !user.emailVerifiedAt) {
      return res.status(403).json({ error: 'Confirme seu e-mail antes de entrar.', code: 'EMAIL_NOT_VERIFIED' })
    }
    if (user.totpEnabledAt) return await requireTotpChallenge(res, user.id)
    await issueSession(res, user.id)
    await recordAuditEvent(user.id, 'auth.password_login')
    return res.json({ success: true, authenticated: true })
  } catch (error) {
    return next(error)
  }
}

export async function requestEmailVerification(req, res, next) {
  const parsed = emailSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: 'Informe um e-mail válido.', code: 'INVALID_EMAIL' })
  try {
    const email = parsed.data.email.toLowerCase()
    await requestVerificationByEmail({ db: prisma, email })
    return res.json({ success: true, message: 'Se a conta ainda precisar de confirmação, enviaremos um link para o e-mail informado.' })
  } catch (error) { return next(error) }
}

export async function confirmEmail(req, res) {
  const token = req.body?.token
  const verified = await verifyEmail({ db: prisma, token })
  if (!verified) return res.status(400).json({ error: 'Este link expirou ou já foi usado.', code: 'INVALID_EMAIL_TOKEN' })
  return res.json({ success: true })
}

export async function requestPasswordResetHandler(req, res, next) {
  const parsed = emailSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: 'Informe um e-mail válido.', code: 'INVALID_EMAIL' })
  try {
    await requestPasswordReset({ db: prisma, email: parsed.data.email.toLowerCase() })
    return res.json({ success: true, message: 'Se houver uma conta para este e-mail, enviaremos um link de redefinição.' })
  } catch (error) { return next(error) }
}

export async function resetPasswordHandler(req, res, next) {
  const parsed = resetSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: 'O link ou a senha informados são inválidos.', code: 'INVALID_RESET' })
  try {
    const changed = await resetPassword({ db: prisma, ...parsed.data })
    if (!changed) return res.status(400).json({ error: 'Este link expirou ou já foi usado.', code: 'INVALID_RESET_TOKEN' })
    return res.json({ success: true })
  } catch (error) { return next(error) }
}

export async function deleteAccountHandler(req, res, next) {
  if (req.body?.confirmation !== 'EXCLUIR CONTA') {
    return res.status(400).json({ error: 'Digite EXCLUIR CONTA para confirmar.', code: 'ACCOUNT_DELETE_CONFIRMATION_REQUIRED' })
  }
  try {
    await deleteAccount(req.auth)
    res.setHeader('Set-Cookie', clearSessionCookie())
    return res.json({ success: true })
  } catch (error) { return next(error) }
}

function oidcAdapter() {
  return new OidcProviderAdapter({
    issuer: process.env.OIDC_ISSUER,
    clientId: process.env.OIDC_CLIENT_ID,
    clientSecret: process.env.OIDC_CLIENT_SECRET
  })
}

function buildRedirectUri(req) {
  const origin = (process.env.API_ORIGIN || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '')
  return `${origin}/api/auth/callback`
}

/**
 * Origem do frontend (app) para onde redirecionar após o login.
 * Em dev o frontend roda em outra porta (ex.: 5173); sem isso o redirect
 * relativo cai na raiz da API (404). Em produção same-origin, retorna ''.
 */
function resolveAppOrigin(req) {
  const configured = process.env.APP_ORIGIN?.trim()
  if (configured) return configured.replace(/\/+$/, '')
  try {
    const referer = req.headers?.referer
    if (referer) return new URL(referer).origin
  } catch { /* ignora referer inválido */ }
  return process.env.NODE_ENV === 'production' ? '' : 'http://localhost:5173'
}

function redirectToApp(req, res, path = '/') {
  const safePath = path.startsWith('/') ? path : `/${path}`
  return res.redirect(`${resolveAppOrigin(req)}${safePath}`)
}

function unavailable(res) {
  return res.status(501).json({ error: 'Provedor de autenticação não configurado.', code: 'OIDC_NOT_CONFIGURED' })
}

/**
 * GET /api/auth/session — retorna estado da sessão atual.
 */
export async function session(req, res) {
  const user = req.auth ? await prisma.user.findUnique({
    where: { id: req.auth.userId },
    select: { name: true, email: true, emailVerifiedAt: true, totpEnabledAt: true, tutorialSeenAt: true }
  }) : null
  return res.json({
    authenticated: Boolean(req.auth),
    authMode: process.env.AUTH_MODE || 'required',
    user: req.auth ? {
      id: req.auth.userId,
      name: user?.name || null,
      email: user?.email || null,
      emailVerified: Boolean(user?.emailVerifiedAt),
      twoFactorEnabled: Boolean(user?.totpEnabledAt),
      tutorialSeenAt: user?.tutorialSeenAt ?? null,
      emailVerificationRequired: isEmailVerificationRequired()
    } : null,
    session: req.auth ? { id: req.auth.sessionId } : null
  })
}

/**
 * POST /api/auth/tutorial-seen — grava na conta que o tutorial já foi visto.
 */
export async function markTutorialSeenHandler(req, res, next) {
  try {
    const tutorialSeenAt = await markTutorialSeen(req.auth.userId)
    return res.json({ tutorialSeenAt })
  } catch (error) { return next(error) }
}

export function providers(req, res) {
  return res.json({
    google: Boolean(process.env.OIDC_ISSUER && process.env.OIDC_CLIENT_ID)
  })
}

/**
 * GET /api/auth/logout — revoga sessão e limpa cookie.
 */
export async function logout(req, res, next) {
  try {
    const token = parseCookies(req.headers?.cookie).nx_session
    if (token) await revokeSession({ db: prisma, token })
    res.setHeader('Set-Cookie', clearSessionCookie())
    return res.json({ success: true })
  } catch (error) { return next(error) }
}

export async function sessions(req, res, next) {
  try { return res.json(await listUserSessions({ db: prisma, userId: req.auth.userId })) }
  catch (error) { return next(error) }
}

export async function revokeOtherSession(req, res, next) {
  try {
    if (req.params.id === req.auth.sessionId) return res.status(400).json({ error: 'Use sair para encerrar a sessão atual.' })
    const revoked = await revokeSessionById({ db: prisma, userId: req.auth.userId, sessionId: req.params.id })
    if (!revoked) return res.status(404).json({ error: 'Sessão não encontrada ou já encerrada.' })
    return res.json({ success: true })
  } catch (error) { return next(error) }
}

export async function revokeAllSessions(req, res, next) {
  try {
    const count = await revokeAllUserSessions({ db: prisma, userId: req.auth.userId })
    await recordAuditEvent(req.auth.userId, 'auth.sessions_revoked_all', { count })
    res.setHeader('Set-Cookie', clearSessionCookie())
    return res.json({ success: true, revoked: count })
  } catch (error) { return next(error) }
}

export async function startTotp(req, res, next) {
  try { return res.json(await beginTotpEnrollment({ db: prisma, userId: req.auth.userId })) }
  catch (error) {
    if (error.code === 'TOTP_KEY_NOT_CONFIGURED') return res.status(503).json({ error: 'O administrador ainda não configurou a chave de segurança do 2FA.', code: error.code })
    if (error.code === 'TOTP_ALREADY_ENABLED') return res.status(409).json({ error: error.message, code: error.code })
    return next(error)
  }
}

export async function confirmTotp(req, res, next) {
  const parsed = totpCodeSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: 'Informe o código de seis dígitos do aplicativo autenticador.' })
  try {
    const result = await confirmTotpEnrollment({ db: prisma, userId: req.auth.userId, code: parsed.data.code })
    if (result) await recordAuditEvent(req.auth.userId, 'auth.totp_enabled')
    return result ? res.json({ success: true, recoveryCodes: result.recoveryCodes }) : res.status(400).json({ error: 'Código inválido ou configuração expirada.' })
  } catch (error) {
    if (error.code === 'TOTP_KEY_NOT_CONFIGURED') return res.status(503).json({ error: 'O administrador ainda não configurou a chave de segurança do 2FA.', code: error.code })
    return next(error)
  }
}

export async function disableTotpHandler(req, res, next) {
  const parsed = totpCodeSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: 'Informe o código de seis dígitos do aplicativo autenticador.' })
  try {
    const disabled = await disableTotp({ db: prisma, userId: req.auth.userId, code: parsed.data.code })
    if (disabled) await recordAuditEvent(req.auth.userId, 'auth.totp_disabled')
    return disabled ? res.json({ success: true }) : res.status(400).json({ error: 'Código inválido.' })
  } catch (error) { return next(error) }
}

export async function totpChallenge(req, res, next) {
  const parsed = totpCodeSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: 'Informe o código de seis dígitos do aplicativo autenticador.' })
  try {
    const token = parseCookies(req.headers?.cookie).nx_totp_challenge
    const userId = await completeTotpChallenge({ db: prisma, token, code: parsed.data.code })
    if (!userId) return res.status(401).json({ error: 'Código inválido ou etapa de verificação expirada.', code: 'INVALID_TOTP' })
    const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 86400000)
    const { token: sessionToken } = await createSession({ db: prisma, userId, expiresAt })
    res.setHeader('Set-Cookie', [clearTotpChallengeCookie(), sessionCookie(sessionToken, expiresAt)])
    return res.json({ success: true, authenticated: true })
  } catch (error) { return next(error) }
}

/**
 * GET /api/auth/login — inicia fluxo OIDC (ou legacy_local).
 */
export async function login(req, res) {
  const returnTo = req.query.returnTo
  if (returnTo && (!String(returnTo).startsWith('/') || String(returnTo).startsWith('//') || String(returnTo).includes('\\'))) {
    return res.status(400).json({ error: 'returnTo inválido.', code: 'INVALID_RETURN_TO' })
  }

  const mode = process.env.AUTH_MODE || 'required'

  // Modo legado local: cria sessão direta sem provedor externo (apenas dev/local).
  if (mode === 'legacy_local') {
    const legacyUserId = process.env.LEGACY_LOCAL_USER_ID
    if (!legacyUserId) {
      return res.status(500).json({ error: 'LEGACY_LOCAL_USER_ID não configurado.', code: 'MISSING_LEGACY_USER' })
    }
    const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000)
    const { token, session } = await createSession({ db: prisma, userId: legacyUserId, expiresAt })
    res.setHeader('Set-Cookie', sessionCookie(token, expiresAt))
    return redirectToApp(req, res, returnTo || '/app')
  }

  // Modo requerido: precisa de provedor OIDC configurado.
  if (!process.env.OIDC_ISSUER || !process.env.OIDC_CLIENT_ID) {
    if (req.headers.accept?.includes('text/html')) {
      const refererOrigin = (() => {
        try {
          return req.headers.referer ? new URL(req.headers.referer).origin : null
        } catch {
          return null
        }
      })()
      const targetOrigin = process.env.APP_ORIGIN || refererOrigin || 'http://localhost:5173'
      return res.redirect(`${targetOrigin}/entrar?error=OIDC_NOT_CONFIGURED`)
    }
    return unavailable(res)
  }

  const state = randomBytes(32).toString('base64url')
  const nonce = randomBytes(32).toString('base64url')
  const codeVerifier = randomBytes(32).toString('base64url')
  const codeChallenge = createHash('sha256').update(codeVerifier).digest('base64url')

  const tx = createOidcTx({ state, nonce, codeVerifier, returnTo: returnTo || '/' })
  const cookieValue = serializeOidcTx(tx)

  const maxAge = OIDC_TX_TTL_MS
  const cookieOpts = `HttpOnly; SameSite=Lax; Path=/api/auth/callback; Max-Age=${Math.floor(maxAge / 1000)}${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`

  res.setHeader('Set-Cookie', `${OIDC_TX_COOKIE}=${encodeURIComponent(cookieValue)}; ${cookieOpts}`)

  const adapter = oidcAdapter()
  const { url } = await adapter.buildAuthorizeUrl({
    state,
    nonce,
    codeChallenge,
    redirectUri: buildRedirectUri(req),
    prompt: undefined
  })

  return res.redirect(url)
}

/**
 * GET /api/auth/callback — callback do OIDC, valida e cria sessão.
 */
export async function callback(req, res) {
  const mode = process.env.AUTH_MODE || 'required'
  if (mode === 'legacy_local') {
    return res.status(409).json({ error: 'Modo local não usa callback OIDC.', code: 'LEGACY_LOCAL_MODE' })
  }
  if (!process.env.OIDC_ISSUER || !process.env.OIDC_CLIENT_ID) {
    return unavailable(res)
  }

  const cookies = parseCookies(req.headers?.cookie)
  const txCookie = cookies[OIDC_TX_COOKIE]
  const tx = txCookie ? deserializeOidcTx(txCookie) : null
  if (!tx) {
    return redirectToApp(req, res, '/entrar?error=auth_expired')
  }

  const expectedState = tx.state
  const expectedNonce = tx.nonce
  const codeVerifier = tx.codeVerifier
  const returnTo = tx.returnTo || '/'

  // Limpa imediatamente o cookie de estado transitório (uso único).
  res.setHeader('Set-Cookie', `${OIDC_TX_COOKIE}=; HttpOnly; SameSite=Lax; Path=/api/auth/callback; Max-Age=0${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`)

  try {
    const adapter = oidcAdapter()
    const identity = await adapter.exchangeAndVerifyCallback({
      callbackUrl: `${req.protocol}://${req.get('host')}${req.originalUrl}`,
      expectedState,
      expectedNonce,
      codeVerifier,
      redirectUri: buildRedirectUri(req)
    })

    const user = await findOrCreateUserByExternalIdentity({
      db: prisma,
      issuer: identity.issuer,
      subject: identity.subject,
      email: identity.claims?.email,
      emailVerified: identity.claims?.emailVerified === true,
      name: identity.claims?.name
    })

    const accountSecurity = await prisma.user.findUnique({ where: { id: user.id }, select: { totpEnabledAt: true } })
    if (accountSecurity?.totpEnabledAt) {
      const challenge = await issueTotpChallenge({ db: prisma, userId: user.id })
      res.setHeader('Set-Cookie', totpChallengeCookie(challenge.token, challenge.expiresAt))
      return redirectToApp(req, res, `/entrar?mfa=1&returnTo=${encodeURIComponent(returnTo)}`)
    }

    const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000)
    const { token, session } = await createSession({ db: prisma, userId: user.id, expiresAt })

    res.setHeader('Set-Cookie', sessionCookie(token, expiresAt))
    await recordAuditEvent(user.id, 'auth.oidc_login')

    return redirectToApp(req, res, returnTo)
  } catch (error) {
    logger.error({ err: error, code: error.code }, 'OIDC callback error')
    // Limpa cookie de estado mesmo em erro para forçar novo login
    res.setHeader('Set-Cookie', `${OIDC_TX_COOKIE}=; HttpOnly; SameSite=Lax; Path=/api/auth/callback; Max-Age=0${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`)
    return redirectToApp(req, res, `/entrar?error=${encodeURIComponent(error.code || 'auth_failed')}`)
  }
}

/**
 * GET /api/auth/logout-url — retorna URL de logout do provedor (opcional).
 */
export async function logoutUrl(req, res) {
  if (!process.env.OIDC_ISSUER || !process.env.OIDC_CLIENT_ID) {
    return unavailable(res)
  }
  const postLogoutRedirectUri = req.query.redirect || '/'
  try {
    const adapter = oidcAdapter()
    const result = await adapter.buildLogoutUrl({ postLogoutRedirectUri })
    if (!result) {
      return res.json({ url: null })
    }
    return res.json(result)
  } catch (error) {
    return res.status(502).json({ error: 'Não foi possível obter URL de logout.', code: 'OIDC_LOGOUT_URL_FAILED' })
  }
}
