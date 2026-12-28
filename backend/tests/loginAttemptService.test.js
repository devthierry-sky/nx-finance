import { test } from 'node:test'
import assert from 'node:assert/strict'
import { recordFailedLogin, clearFailedLogins, loginAttemptPolicy } from '../src/services/loginAttemptService.js'

test('failed-login delay grows exponentially and caps without locking the account', async () => {
  let count = 0
  const db = { async $queryRaw(strings, ...values) { count += 1; assert.equal(JSON.stringify(values).includes('person@example.com'), false); return [{ count }] } }
  const delays = []
  for (let i = 0; i < 8; i += 1) delays.push(await recordFailedLogin({ email: ' Person@Example.com ', db }))
  assert.deepEqual(delays, [250, 500, 1000, 2000, 4000, 8000, 8000, 8000])
  assert.equal(loginAttemptPolicy.maxDelayMs, 8000)
})

test('successful authentication clears only the normalized account bucket', async () => {
  let deleted
  const db = { rateLimitBucket: { async deleteMany(query) { deleted = query; return { count: 1 } } } }
  await clearFailedLogins({ email: ' Person@Example.com ', db })
  assert.match(deleted.where.key, /^[a-f\d]{64}$/)
  assert.equal(JSON.stringify(deleted).includes('person@example.com'), false)
})
