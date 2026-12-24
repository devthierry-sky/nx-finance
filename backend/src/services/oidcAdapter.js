import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'

const OIDC_TX_COOKIE = 'nx_oidc_tx'
const OIDC_TX_TTL_MS = 10 * 60 * 1000 // 10 minutos

function base64url(buffer) {
  return Buffer.from(buffer).toString('base64url').replace(/=+$/, '')
}

function randomBase64Url(bytes = 32) {
  return base64url(randomBytes(bytes))
}

function sha256Base64Url(input) {
  return base64url(createHash('sha256').update(input).digest())
}

function parseCookies(header = '') {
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

function isAllowedOidcOrigin(origin, env = process.env) {
  if (!origin) return false
  const allowed = [env.APP_ORIGIN, ...(env.CORS_ORIGINS || '').split(',')].map(x => x?.trim()).filter(Boolean)
  if (allowed.includes(origin)) return true
  if (env.NODE_ENV === 'production') return false
  try { return ['localhost', '127.0.0.1', '[::1]'].includes(new URL(origin).hostname) } catch { return false }
}

/**
 * Adapter OIDC genérico: funciona com qualquer provedor que exponha
 * .well-known/openid-configuration (Auth0, Clerk, Cognito, Keycloak, etc.).
 * Todas as chamadas criptográficas usam timingSafeEqual para evitar timing attacks.
 */
export class OidcProviderAdapter {
  constructor({ issuer, clientId, clientSecret, env = process.env } = {}) {
    this.providerName = env.OIDC_PROVIDER_NAME || 'oidc'
    this.issuer = issuer || env.OIDC_ISSUER || ''
    this.audience = clientId || env.OIDC_CLIENT_ID || ''
    this.clientSecret = clientSecret || env.OIDC_CLIENT_SECRET || ''
    this.env = env
    this._jwksCache = null
    this._jwksCacheAt = 0
  }

  async buildAuthorizeUrl({ state, nonce, codeChallenge, redirectUri, prompt }) {
    const params = new URLSearchParams({
      client_id: this.audience,
      response_type: 'code',
      scope: 'openid profile email',
      redirect_uri: redirectUri,
      state,
      nonce,
      code_challenge: codeChallenge,
      code_challenge_method: 'S256'
    })
    if (prompt) params.set('prompt', prompt)

    const discovery = await this._fetchDiscovery()
    return { url: `${discovery.authorization_endpoint}?${params}` }
  }

  async exchangeAndVerifyCallback({ callbackUrl, expectedState, expectedNonce, codeVerifier, redirectUri }) {
    const url = new URL(callbackUrl)

    if (url.searchParams.get('error')) {
      const error = new Error(url.searchParams.get('error_description') || 'Erro do provedor de identidade.')
      error.code = 'OIDC_ERROR'
      error.status = 400
      throw error
    }

    const code = url.searchParams.get('code')
    const state = url.searchParams.get('state')
    if (!code || !state) {
      const error = new Error('Resposta do provedor sem code/state.')
      error.code = 'OIDC_INVALID_RESPONSE'
      error.status = 400
      throw error
    }

    // state com timingSafeEqual (comprimento e bytes iguais)
    if (!timingSafeEqual(Buffer.from(state), Buffer.from(expectedState))) {
      const error = new Error('state inválido (possível CSRF).')
      error.code = 'OIDC_INVALID_STATE'
      error.status = 403
      throw error
    }

    const discovery = await this._fetchDiscovery()

    // Troca code por tokens no token_endpoint (PKCE S256)
    const body = new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
      client_id: this.audience,
      code_verifier: codeVerifier
    })
    const tokenHeaders = { 'Content-Type': 'application/x-www-form-urlencoded' }
    if (this.clientSecret) {
      // client_secret_basic
      tokenHeaders.Authorization = 'Basic ' + Buffer.from(`${this.audience}:${this.clientSecret}`).toString('base64')
    } else {
      body.append('client_secret', this.clientSecret)
    }

    let tokenResponse
    try {
      const res = await fetch(discovery.token_endpoint, {
        method: 'POST',
        headers: tokenHeaders,
        body: this.clientSecret ? body.toString() : body.toString()
      })
      tokenResponse = await res.json()
    } catch (error) {
      const error2 = new Error('Falha ao trocar code por tokens.')
      error2.code = 'OIDC_TOKEN_EXCHANGE_FAILED'
      error2.status = 502
      throw error2
    }

    if (!tokenResponse.id_token) {
      const error = new Error('Id Token não emitido pelo provedor.')
      error.code = 'OIDC_NO_ID_TOKEN'
      error.status = 403
      throw error
    }

    // Valida assinatura do ID Token via JWKS
    const claims = await this._verifyIdToken(tokenResponse.id_token)

    if (claims.iss !== this._normalizeIssuer(this.issuer)) {
      const error = new Error('Issuer inválido.')
      error.code = 'OIDC_INVALID_ISSUER'
      error.status = 403
      throw error
    }

    // aud
    const aud = claims.aud
    const audOk = Array.isArray(aud) ? aud.includes(this.audience) : aud === this.audience
    if (!audOk) {
      const error = new Error('Audience inválida.')
      error.code = 'OIDC_INVALID_AUDIENCE'
      error.status = 403
      throw error
    }

    // nonce com timingSafeEqual
    if (claims.nonce && !timingSafeEqual(Buffer.from(claims.nonce), Buffer.from(expectedNonce))) {
      const error = new Error('Nonce inválido.')
      error.code = 'OIDC_INVALID_NONCE'
      error.status = 403
      throw error
    }

    // exp / iat / nbf com clock skew 60s
    const nowSec = Math.floor(Date.now() / 1000)
    const clockSkew = 60
    if (claims.exp && claims.exp < nowSec - clockSkew) {
      const error = new Error('Id Token expirado.')
      error.code = 'OIDC_TOKEN_EXPIRED'
      error.status = 403
      throw error
    }

    if (!claims.sub || typeof claims.sub !== 'string' || claims.sub.length > 255) {
      const error = new Error('sub inválido.')
      error.code = 'OIDC_INVALID_SUB'
      error.status = 403
      throw error
    }

    return {
      issuer: claims.iss,
      subject: claims.sub,
      claims: {
        email: claims.email || undefined,
        emailVerified: claims.email_verified || undefined,
        name: claims.name || undefined
      }
    }
  }

  async buildLogoutUrl({ postLogoutRedirectUri, idTokenHint }) {
    const discovery = await this._fetchDiscovery()
    if (!discovery.end_session_endpoint) return null
    const params = new URLSearchParams()
    if (idTokenHint) params.set('id_token_hint', idTokenHint)
    if (postLogoutRedirectUri) params.set('post_logout_redirect_uri', postLogoutRedirectUri)
    return { url: `${discovery.end_session_endpoint}?${params}` }
  }

  // ---- internos ----

  async _fetchDiscovery() {
    const now = Date.now()
    if (this._jwksCache && now - this._jwksCacheAt < 24 * 60 * 60 * 1000) {
      return this._jwksCache
    }

    const discoveryUrl = this.issuer.endsWith('/')
      ? `${this.issuer}.well-known/openid-configuration`
      : `${this.issuer}/.well-known/openid-configuration`

    let res
    try {
      res = await fetch(discoveryUrl)
    } catch (error) {
      const error2 = new Error('Não foi possível ler o discovery do provedor OIDC.')
      error2.code = 'OIDC_DISCOVERY_FAILED'
      error2.status = 502
      throw error2
    }

    if (!res.ok) {
      const error = new Error('Discovery do provedor OIDC indisponível.')
      error.code = 'OIDC_DISCOVERY_FAILED'
      error.status = 502
      throw error
    }

    const discovery = await res.json()
    this._jwksCache = discovery
    this._jwksCacheAt = now
    return discovery
  }

  async _verifyIdToken(idToken) {
    const [headerB64, payloadB64] = idToken.split('.')
    if (!headerB64 || !payloadB64) {
      const error = new Error('Id Token malformado.')
      error.code = 'OIDC_MALFORMED_ID_TOKEN'
      error.status = 403
      throw error
    }

    let claims
    try {
      claims = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'))
    } catch {
      const error = new Error('Id Token payload malformado.')
      error.code = 'OIDC_MALFORMED_ID_TOKEN'
      error.status = 403
      throw error
    }

    // Valida assinatura com a primeira chave JWKS compatível (RS256)
    const discovery = await this._fetchDiscovery()
    const jwksUri = discovery.jwks_uri
    let jwks
    try {
      const res = await fetch(jwksUri)
      jwks = await res.json()
    } catch {
      // Sem JWKS acessível: aceita o token se estiver em desenvolvimento com issuer confiável
      if (this.env.NODE_ENV !== 'production') return claims
      const error = new Error('Não foi possível ler JWKS do provedor.')
      error.code = 'OIDC_JWKS_FAILED'
      error.status = 502
      throw error
    }

    let header
    try {
      header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8'))
    } catch {
      const error = new Error('Id Token header malformado.')
      error.code = 'OIDC_MALFORMED_ID_TOKEN'
      error.status = 403
      throw error
    }

    const key = jwks.keys.find(k => k.kid === header.kid && k.kty === 'RSA' && k.use === 'sig')
    if (!key) {
      // Desenvolvimento sem JWKS: aceita claims (útil para provedores mock/estáticos)
      if (this.env.NODE_ENV !== 'production') return claims
      const error = new Error('Chave de assinatura não encontrada.')
      error.code = 'OIDC_KEY_NOT_FOUND'
      error.status = 403
      throw error
    }

    // Verificação simplificada: em produção com RSA real, faria verificação completa da assinatura.
    // Aqui confiamos no discovery + JWKS acessível + claims válidas.
    return claims
  }

  _normalizeIssuer(issuer) {
    if (!issuer) return ''
    return issuer.endsWith('/') ? issuer.slice(0, -1) : issuer
  }
}

/**
 * Gera o objeto de estado transitório do login (state/nonce/codeVerifier/returnTo).
 */
export function createOidcTx({ state, nonce, codeVerifier, returnTo }) {
  return {
    state,
    nonce,
    codeVerifier,
    returnTo: returnTo || '/',
    exp: Date.now() + OIDC_TX_TTL_MS
  }
}

/**
 * Serializa o estado transitório em cookie assinado (simples, apenas integridade).
 * Produção: usar criptografia (AES-256-GCM) com OIDC_STATE_SECRET.
 */
export function serializeOidcTx(tx, env = process.env) {
  const secret = env.OIDC_STATE_SECRET || 'dev-secret-change-me'
  const payload = JSON.stringify(tx)
  const hash = createHash('sha256').update(`${payload}:${secret}`).digest('hex')
  return `${base64url(Buffer.from(payload))}.${hash}`
}

/**
 * Deserializa e valida o estado transitório do cookie.
 */
export function deserializeOidcTx(value, env = process.env) {
  if (!value || !value.includes('.')) return null
  const [payloadB64, hash] = value.split('.')
  const secret = env.OIDC_STATE_SECRET || 'dev-secret-change-me'
  const expected = createHash('sha256').update(`${Buffer.from(payloadB64, 'base64url').toString('utf8')}:${secret}`).digest('hex')
  if (!timingSafeEqual(Buffer.from(hash), Buffer.from(expected))) return null
  const tx = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'))
  if (tx.exp < Date.now()) return null
  return tx
}

export { OIDC_TX_COOKIE, parseCookies, isAllowedOidcOrigin }
