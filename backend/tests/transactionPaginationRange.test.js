import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseTransactionPagination } from '../src/lib/transactionPagination.js'

test('accepts inclusive month range for paginated screen queries', () => {
  assert.deepEqual(parseTransactionPagination({
    page: '1', pageSize: '100', fromMonth: '2025-11', toMonth: '2026-02'
  }), {
    success: true,
    data: { page: 1, pageSize: 100, fromMonth: '2025-11', toMonth: '2026-02' }
  })
})

test('rejects incomplete, reversed, and mixed month ranges', () => {
  for (const query of [
    { page: '1', pageSize: '50', fromMonth: '2025-11' },
    { page: '1', pageSize: '50', fromMonth: '2026-02', toMonth: '2025-11' },
    { page: '1', pageSize: '50', month: '2025-11', fromMonth: '2025-10', toMonth: '2025-12' }
  ]) {
    assert.deepEqual(parseTransactionPagination(query), { success: false })
  }
})
