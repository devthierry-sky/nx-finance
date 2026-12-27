import { createHash, createHmac, createPublicKey, randomBytes, timingSafeEqual, verify as verifySignature } from 'node:crypto'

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
    const receivedState = Buffer.from(state)
    const expectedStateBytes = Buffer.from(expectedState)
    if (receivedState.length !== expectedStateBytes.length || !timingSafeEqual(receivedState, expectedStateBytes)) {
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
    if (Array.isArray(aud) && aud.length > 1 && claims.azp !== this.audience) {
      const error = new Error('Authorized party inválida.')
      error.code = 'OIDC_INVALID_AZP'
      error.status = 403
      throw error
    }

    // nonce com timingSafeEqual
    const receivedNonce = typeof claims.nonce === 'string' ? Buffer.from(claims.nonce) : Buffer.alloc(0)
    const expectedNonceBytes = Buffer.from(expectedNonce)
    if (receivedNonce.length !== expectedNonceBytes.length || !timingSafeEqual(receivedNonce, expectedNonceBytes)) {
      const error = new Error('Nonce inválido.')
      error.code = 'OIDC_INVALID_NONCE'
      error.status = 403
      throw error
    }

    // exp / iat / nbf com clock skew 60s
    const nowSec = Math.floor(Date.now() / 1000)
    const clockSkew = 60
    if (!Number.isFinite(claims.exp) || claims.exp < nowSec - clockSkew) {
      const error = new Error('Id Token expirado.')
      error.code = 'OIDC_TOKEN_EXPIRED'
      error.status = 403
      throw error
    }

    if (!Number.isFinite(claims.iat) || claims.iat > nowSec + clockSkew) {
      const error = new Error('Data de emissÃ£o do Id Token invÃ¡lida.')
      error.code = 'OIDC_INVALID_IAT'
      error.status = 403
      throw error
    }

    if (claims.nbf !== undefined && (!Number.isFinite(claims.nbf) || claims.nbf > nowSec + clockSkew)) {
      const error = new Error('Id Token ainda nÃ£o Ã© vÃ¡lido.')
      error.code = 'OIDC_TOKEN_NOT_YET_VALID'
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
    const parts = typeof idToken === 'string' ? idToken.split('.') : []
    if (parts.length !== 3 || parts.some(part => !part)) {
      const error = new Error('ID token is malformed.')
      error.code = 'OIDC_MALFORMED_ID_TOKEN'
      error.status = 403
      throw error
    }
    const [headerB64, payloadB64, signatureB64] = parts

    let header
    let claims
    try {
      header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8'))
      claims = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'))
    } catch {
      const error = new Error('ID token is malformed.')
      error.code = 'OIDC_MALFORMED_ID_TOKEN'
      error.status = 403
      throw error
    }

    if (!header || header.alg !== 'RS256' || typeof header.kid !== 'string' || header.crit) {
      const error = new Error('ID token algorithm or header is unsupported.')
      error.code = 'OIDC_UNSUPPORTED_ALGORITHM'
      error.status = 403
      throw error
    }

    const discovery = await this._fetchDiscovery()
    let jwks
    try {
      const response = await fetch(discovery.jwks_uri)
      if (!response.ok) throw new Error('JWKS request failed')
      jwks = await response.json()
    } catch {
      const error = new Error('Unable to load the identity provider signing keys.')
      error.code = 'OIDC_JWKS_FAILED'
      error.status = 502
      throw error
    }

    const key = jwks.keys?.find(candidate =>
      candidate.kid === header.kid && candidate.kty === 'RSA' &&
      (!candidate.use || candidate.use === 'sig') &&
      (!candidate.alg || candidate.alg === 'RS256') &&
      (!candidate.key_ops || candidate.key_ops.includes('verify'))
    )
    if (!key) {
      const error = new Error('ID token signing key was not found.')
      error.code = 'OIDC_KEY_NOT_FOUND'
      error.status = 403
      throw error
    }

    let validSignature = false
    try {
      const publicKey = createPublicKey({ key, format: 'jwk' })
      validSignature = verifySignature(
        'RSA-SHA256',
        Buffer.from(`${headerB64}.${payloadB64}`),
        publicKey,
        Buffer.from(signatureB64, 'base64url')
      )
    } catch {
      validSignature = false
    }
    if (!validSignature) {
      const error = new Error('ID token signature is invalid.')
      error.code = 'OIDC_INVALID_SIGNATURE'
      error.status = 403
      throw error
    }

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
 * Serializa o estado transitório em cookie autenticado por HMAC-SHA-256.
 * Em produção, exige segredo aleatório de pelo menos 32 bytes.
 */
function getOidcStateSecret(env = process.env) {
  const secret = env.OIDC_STATE_SECRET || (env.NODE_ENV === 'production' ? '' : 'dev-secret-change-me')
  if (!secret || (env.NODE_ENV === 'production' && Buffer.byteLength(secret, 'utf8') < 32)) {
    throw new Error('OIDC_STATE_SECRET must be at least 32 bytes in production.')
  }
  return secret
}

export function serializeOidcTx(tx, env = process.env) {
  const secret = getOidcStateSecret(env)
  const payloadB64 = base64url(Buffer.from(JSON.stringify(tx)))
  const signature = createHmac('sha256', secret).update(payloadB64).digest('base64url')
  return `${payloadB64}.${signature}`
}

/** Deserialize and validate the integrity-protected OIDC transaction cookie. */
export function deserializeOidcTx(value, env = process.env) {
  try {
    if (typeof value !== 'string') return null
    const parts = value.split('.')
    if (parts.length !== 2) return null
    const [payloadB64, received] = parts
    if (!/^[A-Za-z0-9_-]+$/.test(payloadB64) || !/^[A-Za-z0-9_-]{43}$/.test(received)) return null
    const secret = getOidcStateSecret(env)
    const expected = createHmac('sha256', secret).update(payloadB64).digest()
    const actual = Buffer.from(received, 'base64url')
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null
    const tx = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'))
    if (!tx || typeof tx !== 'object' || !Number.isFinite(tx.exp) || tx.exp < Date.now() ||
        typeof tx.state !== 'string' || typeof tx.nonce !== 'string' || typeof tx.codeVerifier !== 'string') {
      return null
    }
    return tx
  } catch {
    return null
  }
}
export { OIDC_TX_COOKIE, parseCookies, isAllowedOidcOrigin }
