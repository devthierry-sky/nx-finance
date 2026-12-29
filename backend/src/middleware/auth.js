import { prisma } from '../lib/prisma.js'
import { validateSession } from '../services/authSessionService.js'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const safeMethods = new Set(['GET', 'HEAD', 'OPTIONS'])

function assertHttpsOrigin(name, value) {
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) throw new Error()
  } catch {
    throw new Error(`${name} must be an HTTPS origin without a path in production.`)
  }
}
export function parseCookies(header = '') {
  const cookies = {}
  for (const part of String(header).split(';')) {
    const index = part.indexOf('=')
    if (index < 1) continue
    const key = part.slice(0, index).trim()
    let value = part.slice(index + 1).trim()
    try { value = decodeURIComponent(value) } catch { continue }
    if (key) cookies[key] = value
  }
  return cookies
}
export function assertAuthConfig(env = process.env) {
  const mode = env.AUTH_MODE || 'required'
  if (!['required', 'legacy_local'].includes(mode)) throw new Error('AUTH_MODE inválido.')
  if (mode === 'legacy_local' && env.NODE_ENV === 'production') throw new Error('AUTH_MODE=legacy_local é proibido em produção.')
  if (mode === 'legacy_local' && !UUID.test(env.LEGACY_LOCAL_USER_ID || '')) throw new Error('LEGACY_LOCAL_USER_ID inválido para AUTH_MODE=legacy_local.')
  if (env.NODE_ENV === 'production') {
    assertHttpsOrigin('APP_ORIGIN', env.APP_ORIGIN || '')
    const corsOrigins = (env.CORS_ORIGINS || '').split(',').map(origin => origin.trim()).filter(Boolean)
    if (!corsOrigins.includes(env.APP_ORIGIN)) {
      throw new Error('CORS_ORIGINS must include APP_ORIGIN in production.')
    }
    for (const origin of corsOrigins) assertHttpsOrigin('CORS_ORIGINS entry', origin)
  }
  const oidcConfigured = Boolean(env.OIDC_ISSUER || env.OIDC_CLIENT_ID || env.OIDC_CLIENT_SECRET)
  if (env.NODE_ENV === 'production' && oidcConfigured) {
    if (!env.OIDC_ISSUER || !env.OIDC_CLIENT_ID) throw new Error('OIDC_ISSUER and OIDC_CLIENT_ID are required when OIDC is configured.')
    if (!env.API_ORIGIN) throw new Error('API_ORIGIN is required in production when OIDC is configured.')
    if (Buffer.byteLength(env.OIDC_STATE_SECRET || '', 'utf8') < 32) throw new Error('OIDC_STATE_SECRET must be at least 32 bytes in production.')
    assertHttpsOrigin('APP_ORIGIN', env.APP_ORIGIN || '')
    assertHttpsOrigin('API_ORIGIN', env.API_ORIGIN)
  }
  if (env.NODE_ENV === 'production' && env.REQUIRE_VERIFIED_EMAIL === 'true') {
    if (!env.RESEND_API_KEY || !env.RESEND_FROM_EMAIL || !env.APP_ORIGIN) {
      throw new Error('REQUIRE_VERIFIED_EMAIL requires RESEND_API_KEY, RESEND_FROM_EMAIL and APP_ORIGIN in production.')
    }
    assertHttpsOrigin('APP_ORIGIN', env.APP_ORIGIN)
  }
  return mode
}
export function isAllowedOrigin(origin, env = process.env) {
  if (!origin) return false
  const allowed = [env.APP_ORIGIN, ...(env.CORS_ORIGINS || '').split(',')].map(x => x?.trim()).filter(Boolean)
  if (allowed.includes(origin)) return true
  if (env.NODE_ENV === 'production') return false
  try { return ['localhost', '127.0.0.1', '[::1]'].includes(new URL(origin).hostname) } catch { return false }
}
export async function resolveActor(req, { db = prisma, env = process.env, now = new Date() } = {}) {
  const mode = assertAuthConfig(env)
  const token = parseCookies(req.headers?.cookie).nx_session
  if (token) {
    const session = await validateSession({ db, token, now })
    return session ? { actor: Object.freeze({ userId: session.userId, sessionId: session.id, mode: 'session' }), invalidCookie: false } : { actor: null, invalidCookie: true }
  }
  if (mode === 'legacy_local') return { actor: Object.freeze({ userId: env.LEGACY_LOCAL_USER_ID, sessionId: null, mode }), invalidCookie: false }
  return { actor: null, invalidCookie: false }
}
export function requireCsrfProtection(req, res, next) {
  if (safeMethods.has(req.method)) return next()
  const get = name => req.get?.(name) ?? req.headers?.[name.toLowerCase()]
  let origin = get('origin')
  if (!origin && get('referer')) { try { origin = new URL(get('referer')).origin } catch {} }
  const crossSite = get('sec-fetch-site') === 'cross-site'
  if (!isAllowedOrigin(origin) || (crossSite && !isAllowedOrigin(origin)) || (!String(get('content-type') || '').toLowerCase().startsWith('application/json') && get('x-nx-csrf') !== '1')) return res.status(403).json({ error: 'Origem da requisição não autorizada.', code: 'CSRF_REJECTED' })
  return next()
}
export function optionalAuth(req, res, next) {
  resolveActor(req).then(({ actor }) => { req.auth = actor ?? null; next() }).catch(next)
}
export function requireAuth(req, res, next) {
  resolveActor(req).then(({ actor }) => {
    if (!actor) return res.status(401).json({ error: 'Autenticação necessária.', code: 'UNAUTHENTICATED' })
    req.auth = actor
    if (actor.mode === 'session' && !safeMethods.has(req.method)) return requireCsrfProtection(req, res, next)
    return next()
  }).catch(next)
}
export function sessionCookie(token, expiresAt, env = process.env) {
  return `nx_session=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/;${env.NODE_ENV === 'production' ? ' Secure;' : ''} Expires=${new Date(expiresAt).toUTCString()}`
}
export function clearSessionCookie(env = process.env) { return `nx_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0;${env.NODE_ENV === 'production' ? ' Secure;' : ''}` }
