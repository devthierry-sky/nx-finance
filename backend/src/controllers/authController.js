import { createHash } from 'node:crypto'

import { prisma } from '../lib/prisma.js'
import { createSession, revokeSession } from '../services/authSessionService.js'
import { findOrCreateUserByExternalIdentity } from '../services/authIdentityService.js'
import { OidcProviderAdapter, createOidcTx, serializeOidcTx, deserializeOidcTx, OIDC_TX_COOKIE, isAllowedOidcOrigin } from '../services/oidcAdapter.js'
import { clearSessionCookie, parseCookies } from '../middleware/auth.js'

const SESSION_TTL_DAYS = 7

function oidcAdapter() {
  return new OidcProviderAdapter({
    issuer: process.env.OIDC_ISSUER,
    clientId: process.env.OIDC_CLIENT_ID,
    clientSecret: process.env.OIDC_CLIENT_SECRET
  })
}

function buildRedirectUri(req) {
  const origin = process.env.APP_ORIGIN || `${req.protocol}://${req.get('host')}`
  return `${origin}/api/auth/callback`
}

function unavailable(res) {
  return res.status(501).json({ error: 'Provedor de autenticação não configurado.', code: 'OIDC_NOT_CONFIGURED' })
}

/**
 * GET /api/auth/session — retorna estado da sessão atual.
 */
export function session(req, res) {
  return res.json({
    authenticated: Boolean(req.auth),
    authMode: process.env.AUTH_MODE || 'required',
    user: req.auth ? { id: req.auth.userId } : null,
    session: req.auth ? { id: req.auth.sessionId } : null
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
    res.setHeader('Set-Cookie', `nx_session=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Expires=${new Date(expiresAt).toUTCString()}${process.env.NODE_ENV === 'production' ? ' Secure' : ''}`)
    return res.redirect(returnTo || '/')
  }

  // Modo requerido: precisa de provedor OIDC configurado.
  if (!process.env.OIDC_ISSUER || !process.env.OIDC_CLIENT_ID) {
    return unavailable(res)
  }

  const state = require('crypto').randomBytes(32).toString('base64url')
  const nonce = require('crypto').randomBytes(32).toString('base64url')
  const codeVerifier = require('crypto').randomBytes(32).toString('base64url')
  const codeChallenge = require('crypto').createHash('sha256').update(codeVerifier).digest('base64url')

  const tx = createOidcTx({ state, nonce, codeVerifier, returnTo: returnTo || '/' })
  const cookieValue = serializeOidcTx(tx)

  const maxAge = OIDC_TX_TTL_MS
  const cookieOpts = `HttpOnly; SameSite=Lax; Path=/api/auth/callback; Max-Age=${Math.floor(maxAge / 1000)}${process.env.NODE_ENV === 'production' ? ' Secure' : ''}`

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
    return res.redirect('/login?error=auth_expired')
  }

  const expectedState = tx.state
  const expectedNonce = tx.nonce
  const codeVerifier = tx.codeVerifier
  const returnTo = tx.returnTo || '/'

  // Limpa imediatamente o cookie de estado transitório (uso único).
  res.setHeader('Set-Cookie', `${OIDC_TX_COOKIE}=; HttpOnly; SameSite=Lax; Path=/api/auth/callback; Max-Age=0${process.env.NODE_ENV === 'production' ? ' Secure' : ''}`)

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
      subject: identity.subject
    })

    const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000)
    const { token, session } = await createSession({ db: prisma, userId: user.id, expiresAt })

    res.setHeader('Set-Cookie', `nx_session=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Expires=${new Date(expiresAt).toUTCString()}${process.env.NODE_ENV === 'production' ? ' Secure' : ''}`)

    return res.redirect(returnTo)
  } catch (error) {
    console.error('OIDC callback error:', error.code, error.message)
    // Limpa cookie de estado mesmo em erro para forçar novo login
    res.setHeader('Set-Cookie', `${OIDC_TX_COOKIE}=; HttpOnly; SameSite=Lax; Path=/api/auth/callback; Max-Age=0${process.env.NODE_ENV === 'production' ? ' Secure' : ''}`)
    return res.redirect(`/login?error=${encodeURIComponent(error.code || 'auth_failed')}`)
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
