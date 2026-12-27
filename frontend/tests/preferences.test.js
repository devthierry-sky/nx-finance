import { test } from 'node:test'
import assert from 'node:assert/strict'
import { applyUiPreferences } from '../src/services/preferences.js'

test('UI preferences apply light and dark themes with a dark fallback', () => {
  const originalDocument = globalThis.document
  globalThis.document = { documentElement: { dataset: {} } }
  try {
    applyUiPreferences({ theme: 'light', density: 'compact', fontSize: 'large' })
    assert.deepEqual(globalThis.document.documentElement.dataset, {
      theme: 'light', density: 'compact', fontSize: 'large'
    })
    applyUiPreferences({ theme: 'unknown' })
    assert.equal(globalThis.document.documentElement.dataset.theme, 'dark')
  } finally {
    globalThis.document = originalDocument
  }
})
