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

function normalizeText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Sugere uma categoria com base em regras de palavra-chave (ex.: { keyword: 'uber', categoryId }).
 */
export function suggestCategoryForDescription(description, rules = []) {
  const normalized = normalizeText(description)
  if (!normalized) return null
  for (const rule of rules) {
    const keyword = normalizeText(rule?.keyword)
    if (keyword && normalized.includes(keyword) && rule.categoryId) {
      return rule.categoryId
    }
  }
  return null
}

/**
 * Marca linhas importadas que parecem duplicatas de transacoes ja existentes
 * (mesma data, mesmo valor em centavos e descricao semelhante/igual).
 */
export function detectStatementDuplicates(rows = [], existingTransactions = []) {
  const existingKeys = new Set()
  const existingByDateAmount = new Map()

  for (const tx of existingTransactions) {
    const date = String(tx.date || '').slice(0, 10)
    const cents = Math.round(Math.abs(Number(tx.amount) || 0) * 100)
    const desc = normalizeText(tx.description)
    const key = `${date}|${cents}|${desc}`
    existingKeys.add(key)

    const daKey = `${date}|${cents}`
    const list = existingByDateAmount.get(daKey) || []
    list.push(desc)
    existingByDateAmount.set(daKey, list)
  }

  return rows.map((row) => {
    const date = String(row.date || '').slice(0, 10)
    const cents = Math.round(Math.abs(Number(row.amount) || 0) * 100)
    const desc = normalizeText(row.description)
    const exactMatch = existingKeys.has(`${date}|${cents}|${desc}`)
    const candidates = existingByDateAmount.get(`${date}|${cents}`) || []
    const fuzzyMatch = !exactMatch && candidates.some((existingDesc) => (
      existingDesc && desc && (existingDesc.includes(desc) || desc.includes(existingDesc))
    ))
    return {
      ...row,
      isDuplicate: exactMatch || fuzzyMatch,
      duplicateReason: exactMatch ? 'exact' : (fuzzyMatch ? 'similar_description' : null)
    }
  })
}

/**
 * Aplica regras de categorizacao automatica e deteccao de duplicatas antes do preview.
 */
export function prepareStatementPreview(rows = [], { existingTransactions = [], rules = [] } = {}) {
  const withDuplicates = detectStatementDuplicates(rows, existingTransactions)
  return withDuplicates.map((row) => ({
    ...row,
    suggestedCategoryId: suggestCategoryForDescription(row.description, rules)
  }))
}
