/**
 * Presets de importacao de faturas em PDF/texto de bancos brasileiros.
 */

const BANK_SIGNATURES = [
  { id: 'nubank', name: 'Nubank', regex: /nubank|nu pagamentos/i },
  { id: 'inter', name: 'Inter', regex: /banco inter|fatura inter/i },
  { id: 'itau', name: 'Itaú', regex: /ita[uú]|itaucard/i },
  { id: 'c6', name: 'C6 Bank', regex: /c6\s*bank|banco c6/i },
  { id: 'bradesco', name: 'Bradesco', regex: /bradesco|bradescard/i }
]

const MONTH_MAP = {
  jan: '01', fev: '02', mar: '03', abr: '04', mai: '05', jun: '06',
  jul: '07', ago: '08', set: '09', out: '10', nov: '11', dez: '12'
}

function parseBrAmount(raw) {
  const cleaned = String(raw || '').replace(/[R$\s]/gi, '')
  const normalized = cleaned.includes(',')
    ? cleaned.replace(/\./g, '').replace(',', '.')
    : cleaned
  const value = Number(normalized)
  return Number.isFinite(value) && value > 0 ? Math.round(value * 100) / 100 : null
}

/**
 * Detecta o banco provavel a partir do texto da fatura.
 */
export function detectInvoiceBank(text) {
  const source = String(text || '')
  const match = BANK_SIGNATURES.find((bank) => bank.regex.test(source))
  return match ? { id: match.id, name: match.name } : { id: 'generic', name: 'Genérico' }
}

/**
 * Extrai compras e parcelas (ex.: "12/12", "15 DEZ") de um texto de fatura.
 */
export function parseBankInvoiceText(text, { year = new Date().getUTCFullYear() } = {}) {
  const bank = detectInvoiceBank(text)
  const lines = String(text || '').split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
  const items = []

  const lineRegex = /^(\d{2}\s+(?:JAN|FEV|MAR|ABR|MAI|JUN|JUL|AGO|SET|OUT|NOV|DEZ)|\d{2}\/\d{2}(?:\/\d{4})?)\s+(.+?)\s+(?:R\$\s*)?(\d{1,3}(?:\.\d{3})*,\d{2})$/i
  const installmentRegex = /(\d{1,2})\s*\/\s*(\d{1,2})\s*$/

  for (const line of lines) {
    const match = lineRegex.exec(line)
    if (!match) continue
    const [, rawDate, rawDesc, rawAmount] = match
    const amount = parseBrAmount(rawAmount)
    if (!amount) continue

    let date = ''
    const monthTextMatch = /^(\d{2})\s+([a-z]{3})$/i.exec(rawDate)
    if (monthTextMatch) {
      const mm = MONTH_MAP[monthTextMatch[2].toLowerCase()]
      if (mm) date = `${year}-${mm}-${monthTextMatch[1]}`
    } else if (/^\d{2}\/\d{2}\/\d{4}$/.test(rawDate)) {
      const [d, m, y] = rawDate.split('/')
      date = `${y}-${m}-${d}`
    } else if (/^\d{2}\/\d{2}$/.test(rawDate)) {
      const [d, m] = rawDate.split('/')
      date = `${year}-${m}-${d}`
    }
    if (!date) continue
    const parsedDate = new Date(`${date}T00:00:00.000Z`)
    if (Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== date) continue

    const instMatch = installmentRegex.exec(rawDesc.trim())
    const installment = instMatch
      ? { current: Number(instMatch[1]), total: Number(instMatch[2]) }
      : null
    const baseDescription = installment
      ? rawDesc.trim().replace(installmentRegex, '').trim()
      : rawDesc.trim()

    items.push({
      date,
      description: installment ? `${baseDescription} (${installment.current}/${installment.total})` : baseDescription,
      amount,
      installment
    })
  }

  return { bank, items }
}
