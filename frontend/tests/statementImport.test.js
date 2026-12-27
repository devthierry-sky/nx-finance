import test from 'node:test'
import assert from 'node:assert/strict'
import { parseCsvStatement, parseOfxStatement } from '../src/services/statementImport.js'

test('parse CSV bank statement dates, decimal comma and signed values', () => {
  assert.deepEqual(parseCsvStatement('Data;Descrição;Valor\n27/12/2026;Mercado;-123,45'), [
    { date: '2026-12-27', description: 'Mercado', amount: -123.45, reference: '' }
  ])
})

test('parse OFX transactions and FITID', () => {
  const rows = parseOfxStatement('<OFX><BANKTRANLIST><STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261227000000<TRNAMT>-12.34<FITID>tx-1<NAME>Cafe</STMTTRN></BANKTRANLIST></OFX>')
  assert.equal(rows.length, 1)
  assert.deepEqual(rows[0], { date: '2026-12-27', description: 'Cafe', amount: -12.34, reference: 'tx-1' })
})

test('parse CSV with quoted commas, US decimal and parenthesized negative amount', () => {
  assert.deepEqual(parseCsvStatement('Date,Description,Amount\n2026-12-27,"Cafe, downtown","(1,234.50)"'), [
    { date: '2026-12-27', description: 'Cafe, downtown', amount: -1234.5, reference: '' }
  ])
})
