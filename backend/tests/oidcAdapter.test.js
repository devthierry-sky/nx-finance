import { test } from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync, sign } from 'node:crypto'
import {
  OidcProviderAdapter,
  createOidcTx,
  serializeOidcTx,
  deserializeOidcTx
} from '../src/services/oidcAdapter.js'
import { assertAuthConfig, sessionCookie } from '../src/middleware/auth.js'

const issuer = 'https://issuer.example'
const clientId = 'nx-client'
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'test-key', use: 'sig', alg: 'RS256' }

function makeToken(claimOverrides = {}) {
  const header = Buffer.from(JSON.stringify({ alg: 'RS256', kid: jwk.kid })).toString('base64url')
  const claims = {
    iss: issuer,
    aud: clientId,
    sub: 'user-123',
    nonce: 'expected-nonce',
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + 300,
    ...claimOverrides
  }
  const payload = Buffer.from(JSON.stringify(claims)).toString('base64url')
  const input = `${header}.${payload}`
  return `${input}.${sign('RSA-SHA256', Buffer.from(input), privateKey).toString('base64url')}`
}

function mockFetch(token) {
  return async url => {
    if (String(url).includes('.well-known/openid-configuration')) {
      return { ok: true, json: async () => ({ issuer, jwks_uri: `${issuer}/keys`, token_endpoint: `${issuer}/token` }) }
    }
    if (String(url) === `${issuer}/keys`) return { ok: true, json: async () => ({ keys: [jwk] }) }
    if (String(url) === `${issuer}/token`) return { ok: true, json: async () => ({ id_token: token }) }
    throw new Error(`Unexpected request: ${url}`)
  }
}

test('OIDC accepts a correctly signed RS256 token', async () => {
  const previousFetch = globalThis.fetch
  globalThis.fetch = mockFetch(makeToken())
  try {
    const adapter = new OidcProviderAdapter({ issuer, clientId, env: {} })
    const result = await adapter._verifyIdToken(makeToken())
    assert.equal(result.sub, 'user-123')
  } finally {
    globalThis.fetch = previousFetch
  }
})

test('OIDC rejects a modified signature', async () => {
  const previousFetch = globalThis.fetch
  const valid = makeToken()
  const [header, payload] = valid.split('.')
  globalThis.fetch = mockFetch(`${header}.${payload}.${Buffer.alloc(256).toString('base64url')}`)
  try {
    const adapter = new OidcProviderAdapter({ issuer, clientId, env: {} })
    await assert.rejects(adapter._verifyIdToken(`${header}.${payload}.${Buffer.alloc(256).toString('base64url')}`), { code: 'OIDC_INVALID_SIGNATURE' })
  } finally {
    globalThis.fetch = previousFetch
  }
})

test('OIDC callback requires a nonce and an exp claim', async () => {
  const previousFetch = globalThis.fetch
  const adapter = new OidcProviderAdapter({ issuer, clientId, env: {} })
  const callback = 'https://api.example/api/auth/callback?code=abc&state=expected-state'
  const args = { callbackUrl: callback, expectedState: 'expected-state', expectedNonce: 'expected-nonce', codeVerifier: 'verifier', redirectUri: 'https://api.example/api/auth/callback' }
  try {
    globalThis.fetch = mockFetch(makeToken({ nonce: undefined }))
    await assert.rejects(adapter.exchangeAndVerifyCallback(args), { code: 'OIDC_INVALID_NONCE' })

    globalThis.fetch = mockFetch(makeToken({ exp: undefined }))
    adapter._jwksCache = null
    await assert.rejects(adapter.exchangeAndVerifyCallback(args), { code: 'OIDC_TOKEN_EXPIRED' })
  } finally {
    globalThis.fetch = previousFetch
  }
})

test('OIDC transaction cookie requires a production secret and detects tampering', () => {
  const tx = createOidcTx({ state: 'state', nonce: 'nonce', codeVerifier: 'verifier' })
  assert.throws(() => serializeOidcTx(tx, { NODE_ENV: 'production' }), /OIDC_STATE_SECRET/)
  const env = { NODE_ENV: 'production', OIDC_STATE_SECRET: 'a'.repeat(32) }
  const cookie = serializeOidcTx(tx, env)
  assert.deepEqual(deserializeOidcTx(cookie, env), tx)
  assert.equal(deserializeOidcTx(`${cookie}x`, env), null)
})

test('production requires HTTPS app/CORS origins; OIDC requires its API origin and a strong state secret', () => {
  const base = { NODE_ENV: 'production', AUTH_MODE: 'required', APP_ORIGIN: 'https://app.example', CORS_ORIGINS: 'https://app.example', OIDC_ISSUER: issuer, OIDC_CLIENT_ID: clientId }
  assert.throws(() => assertAuthConfig({ ...base, APP_ORIGIN: '' }), /APP_ORIGIN/)
  assert.throws(() => assertAuthConfig({ ...base, CORS_ORIGINS: 'https://other.example' }), /CORS_ORIGINS/)
  assert.throws(() => assertAuthConfig({ ...base, CORS_ORIGINS: 'https://app.example,http://other.example' }), /CORS_ORIGINS entry/)
  assert.throws(() => assertAuthConfig(base), /API_ORIGIN/)
  assert.throws(() => assertAuthConfig({ ...base, API_ORIGIN: 'https://api.example' }), /OIDC_STATE_SECRET/)
  assert.throws(() => assertAuthConfig({ ...base, API_ORIGIN: 'https://api.example/path', OIDC_STATE_SECRET: 's'.repeat(32) }), /API_ORIGIN/)
  assert.equal(assertAuthConfig({ ...base, API_ORIGIN: 'https://api.example', OIDC_STATE_SECRET: 's'.repeat(32) }), 'required')
  assert.match(sessionCookie('token', new Date(Date.now() + 1000), { NODE_ENV: 'production' }), /; Secure;/)
})
