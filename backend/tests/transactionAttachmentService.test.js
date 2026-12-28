import { test } from 'node:test'
import assert from 'node:assert/strict'
import { addAttachment, AttachmentError, transactionAttachmentInternals } from '../src/services/transactionAttachmentService.js'

test('attachments validate file signatures instead of trusting extensions', () => {
  assert.equal(transactionAttachmentInternals.detectMime(Buffer.from('%PDF-1.7\n')), 'application/pdf')
  assert.equal(transactionAttachmentInternals.detectMime(Buffer.from([0xff, 0xd8, 0xff, 0x00])), 'image/jpeg')
  assert.equal(transactionAttachmentInternals.detectMime(Buffer.from('<script>alert(1)</script>')), null)
})

test('attachment filenames are made safe for storage metadata and path traversal is rejected', () => {
  assert.equal(transactionAttachmentInternals.safeOriginalName('../../recibo.pdf'), 'recibo.pdf')
  assert.throws(() => transactionAttachmentInternals.storagePath('user', '../escape.pdf'), /Anexo inválido/)
  assert.equal(transactionAttachmentInternals.MAX_BYTES, 8 * 1024 * 1024)
})

function attachmentDb({ count = 0, userBytes = 0 } = {}) {
  return {
    transaction: { findFirst: async () => ({ id: 'transaction-1' }) },
    transactionAttachment: {
      count: async () => count,
      aggregate: async () => ({ _sum: { byteSize: userBytes } })
    }
  }
}

test('attachment upload enforces per-transaction and per-user quotas before writing files', async () => {
  const pdf = Buffer.from('%PDF-1.7\\n')
  await assert.rejects(
    addAttachment('user-1', 'transaction-1', pdf, 'receipt.pdf', attachmentDb({ count: 12 })),
    error => error instanceof AttachmentError && error.status === 409
  )
  await assert.rejects(
    addAttachment('user-1', 'transaction-1', pdf, 'receipt.pdf', attachmentDb({ userBytes: 250 * 1024 * 1024 })),
    error => error instanceof AttachmentError && error.status === 413
  )
})
