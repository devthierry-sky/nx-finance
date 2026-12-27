import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseEnv } from '../src/lib/env.js'

const base = { DATABASE_URL: 'postgresql://local:local@localhost:5432/monevo_test' }

test('parseEnv retains Resend credentials and display-name sender configuration', () => {
  const env = parseEnv({
    ...base,
    RESEND_API_KEY: 're_test_key',
    RESEND_FROM_EMAIL: 'NX Finance <contas@example.com>',
    REQUIRE_VERIFIED_EMAIL: 'true'
  })
  assert.equal(env.RESEND_API_KEY, 're_test_key')
  assert.equal(env.RESEND_FROM_EMAIL, 'NX Finance <contas@example.com>')
  assert.equal(env.REQUIRE_VERIFIED_EMAIL, 'true')
})

test('Resend remains optional when email verification is disabled', () => {
  const env = parseEnv(base)
  assert.equal(env.RESEND_API_KEY, undefined)
  assert.equal(env.RESEND_FROM_EMAIL, undefined)
  assert.equal(env.REQUIRE_VERIFIED_EMAIL, 'false')
})
