import test from 'node:test'
import assert from 'node:assert/strict'
import { withAdvisoryLock } from '../src/lib/advisoryLock.js'
import { registerErrorReporter, reportError } from '../src/lib/errorReporter.js'

test('withAdvisoryLock runs fn when lock acquired and always unlocks', async () => {
  const queries = []
  const mockDb = {
    async $queryRaw(strings) {
      const sql = strings.join('?')
      queries.push(sql)
      if (sql.includes('pg_try_advisory_lock')) {
        return [{ acquired: true }]
      }
      return [{ pg_advisory_unlock: true }]
    }
  }

  let ran = false
  const outcome = await withAdvisoryLock('daily-backup', async () => {
    ran = true
    return 'ok'
  }, mockDb)

  assert.equal(ran, true)
  assert.deepEqual(outcome, { skipped: false, result: 'ok' })
  assert.equal(queries.length, 2)
  assert.ok(queries[0].includes('pg_try_advisory_lock'))
  assert.ok(queries[1].includes('pg_advisory_unlock'))
})

test('withAdvisoryLock unlocks even when fn throws', async () => {
  const queries = []
  const mockDb = {
    async $queryRaw(strings) {
      const sql = strings.join('?')
      queries.push(sql)
      if (sql.includes('pg_try_advisory_lock')) return [{ acquired: true }]
      return [{ pg_advisory_unlock: true }]
    }
  }

  await assert.rejects(
    () => withAdvisoryLock('market-refresh', async () => {
      throw new Error('boom')
    }, mockDb),
    /boom/
  )
  assert.equal(queries.length, 2)
  assert.ok(queries[1].includes('pg_advisory_unlock'))
})

test('withAdvisoryLock skips fn when lock is already held', async () => {
  const mockDb = {
    async $queryRaw() {
      return [{ acquired: false }]
    }
  }
  let ran = false
  const outcome = await withAdvisoryLock('daily-backup', async () => {
    ran = true
  }, mockDb)
  assert.equal(ran, false)
  assert.deepEqual(outcome, { skipped: true, reason: 'lock_held' })
})

test('errorReporter delegates to registered reporter and isolates reporter failures', () => {
  const captured = []
  registerErrorReporter((err, ctx) => {
    captured.push({ message: err.message, ctx })
  })
  reportError(new Error('test-err'), { route: '/api/test' })
  assert.equal(captured.length, 1)
  assert.equal(captured[0].message, 'test-err')
  assert.deepEqual(captured[0].ctx, { route: '/api/test' })

  registerErrorReporter(() => {
    throw new Error('reporter-crash')
  })
  assert.doesNotThrow(() => reportError(new Error('safe-err')))
  registerErrorReporter(null)
})
