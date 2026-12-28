import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildPdfBytes } from '../src/services/pdfExport.js'

test('builds a valid multi-page PDF with Portuguese text encoded in WinAnsi', () => {
  const bytes = buildPdfBytes({ title: 'Fatura do cartão', subtitle: 'Fechamento em 2026-12-25', lines: Array.from({ length: 60 }, (_, i) => `Compra ${i + 1}: café e mercado — R$ 10,00`) })
  const pdf = Buffer.from(bytes).toString('latin1')
  assert.ok(pdf.startsWith('%PDF-1.4'))
  assert.match(pdf, /\/Count 2/)
  assert.match(pdf, /startxref\n\d+\n%%EOF/)
  assert.match(pdf, /636166E9/) // café in Windows-1252
})
