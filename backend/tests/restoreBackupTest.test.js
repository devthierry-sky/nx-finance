import { test } from 'node:test'
import assert from 'node:assert/strict'
import { validateRestoreTarget } from '../scripts/restore-backup-test.js'

test('restore tool accepts only a separate database whose name ends in _test', () => {
  assert.equal(validateRestoreTarget('postgresql://user:pass@localhost:5432/monevo_test', 'postgresql://user:pass@localhost:5432/monevo'), 'monevo_test')
  assert.throws(() => validateRestoreTarget('postgresql://user:pass@localhost:5432/monevo', 'postgresql://user:pass@localhost:5432/monevo_live'), /must end with _test/)
  assert.throws(() => validateRestoreTarget('postgresql://user:pass@localhost:5432/monevo_test', 'postgresql://other:other@localhost:5432/monevo_test'), /must not be the active DATABASE_URL/)
  assert.throws(() => validateRestoreTarget('not-a-url', ''), /invalid/)
})
