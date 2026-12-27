function field(block, name) {
  const match = new RegExp(`<${name}>([^<\\r\\n]*)`, 'i').exec(block)
  return match?.[1]?.trim() || ''
}

function amountValue(value) {
  const text = String(value || '').trim()
  if (!text) return NaN
  const negativeByParens = /^\(.*\)$/.test(text)
    const cleaned = text.replace(/[()\sR$€£]/g, '')
    const decimalComma = /,\d{1,2}$/.test(cleaned)
  const normalized = decimalComma
    ? cleaned.replace(/\./g, '').replace(',', '.')
    : cleaned.replace(/,/g, '')
  const parsed = Number(normalized)
  return negativeByParens ? -Math.abs(parsed) : parsed
}

function dateValue(value) {
  const compact = String(value || '').slice(0, 8)
  return /^\d{8}$/.test(compact) ? `${compact.slice(0, 4)}-${compact.slice(4, 6)}-${compact.slice(6, 8)}` : ''
}

export function parseOfxStatement(text) {
  const records = [...String(text).matchAll(/<STMTTRN>([\s\S]*?)(?:<\/STMTTRN>|(?=<STMTTRN>|<\/BANKTRANLIST>))/gi)]
  return records.map(([, block]) => ({
    date: dateValue(field(block, 'DTPOSTED')),
    description: field(block, 'NAME') || field(block, 'MEMO') || 'Importado OFX',
    amount: amountValue(field(block, 'TRNAMT')),
    reference: field(block, 'FITID')
  })).filter(row => row.date && Number.isFinite(row.amount) && row.amount !== 0)
}

export function parseCsvStatement(text) {
  const lines = String(text).split(/\r?\n/).map(line => line.trim()).filter(Boolean)
  const dataLines = lines.length > 1 && /data|date|descri/i.test(lines[0]) ? lines.slice(1) : lines
  return dataLines.map(line => {
    if (line.includes(';')) {
      const parts = line.split(';').map(part => part.replace(/^"|"$/g, '').trim())
      if (parts.length < 3) return null
      return { date: normalizeCsvDate(parts[0]), description: parts[1] || 'Importado CSV', amount: amountValue(parts[2]), reference: '' }
    }
    const parts = [...line.matchAll(/(?:^|[,;])(?:"((?:[^"]|"")*)"|([^,;]*))/g)]
      .map(match => (match[1] ?? match[2] ?? '').replace(/""/g, '"').trim())
    if (line.includes(',') && !line.includes(';') && parts.length > 3) {
      const rawDate = parts[0]
      const amountIndex = parts.length - 1
      return { date: normalizeCsvDate(rawDate), description: parts.slice(1, amountIndex).join(', '), amount: amountValue(parts[amountIndex]), reference: '' }
    }
    if (parts.length < 3) return null
    const [rawDate, description, rawAmount] = parts
    const date = normalizeCsvDate(rawDate)
    return { date, description: description || 'Importado CSV', amount: amountValue(rawAmount), reference: '' }
  }).filter(row => row && /^\d{4}-\d{2}-\d{2}$/.test(row.date) && Number.isFinite(row.amount) && row.amount !== 0)
}

function normalizeCsvDate(rawDate) {
  const brDate = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(rawDate).trim())
  return brDate ? `${brDate[3]}-${brDate[2]}-${brDate[1]}` : String(rawDate).trim()
}
