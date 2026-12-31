import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildPdfBytes } from '../src/services/pdfExport.js'

test('builds a structured PDF with summary cards and a table', () => {
  const rows = Array.from({ length: 30 }, (_, i) => [
    `0${(i % 9) + 1}/12/2026`,
    `Compra ${i + 1}`,
    { text: 'Despesa', align: 'center', tone: 'negative' },
    'Compras',
    { text: `R$ ${i + 1},00`, align: 'right', tone: 'negative', bold: true }
  ])
  const bytes = buildPdfBytes({
    title: 'Relatório de movimentações',
    subtitle: 'Monevo · Dezembro de 2026',
    summary: [
      { label: 'Lançamentos', value: '30' },
      { label: 'Receitas', value: 'R$ 100,00', tone: 'positive' },
      { label: 'Despesas', value: 'R$ 465,00', tone: 'negative' },
      { label: 'Saldo', value: '-R$ 365,00', tone: 'negative' }
    ],
    table: {
      headers: [
        { label: 'Data', width: 66 },
        { label: 'Descrição', width: 176 },
        { label: 'Tipo', width: 92, align: 'center' },
        { label: 'Categoria', width: 92 },
        { label: 'Valor', width: 85, align: 'right' }
      ],
      rows
    }
  })
  const pdf = Buffer.from(bytes).toString('latin1')
  assert.ok(pdf.startsWith('%PDF-1.4'))
  assert.match(pdf, /Helvetica-Bold/)
  assert.match(pdf, /\/F2/)
  assert.match(pdf, /re f/)
  assert.match(pdf, /\d RE| re f/)
})

test('builds a valid multi-page PDF with Portuguese text encoded in WinAnsi', () => {
  const bytes = buildPdfBytes({ title: 'Fatura do cartão', subtitle: 'Fechamento em 2026-12-25', lines: Array.from({ length: 60 }, (_, i) => `Compra ${i + 1}: café e mercado — R$ 10,00`) })
  const pdf = Buffer.from(bytes).toString('latin1')
  assert.ok(pdf.startsWith('%PDF-1.4'))
  assert.match(pdf, /\/Count 2/)
  assert.match(pdf, /startxref\n\d+\n%%EOF/)
  assert.match(pdf, /636166E9/) // café in Windows-1252
})
