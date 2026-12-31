/**
 * Parser de lancamento rapido por linguagem natural em portugues.
 * Ex.: "almoco 42,50 ontem nubank" -> { description, amount, date, type, creditCardId, categoryId }
 */

function normalizeText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

function toIsoDate(date) {
  return date.toISOString().slice(0, 10)
}

function addDays(baseDate, days) {
  const d = new Date(baseDate.getTime())
  d.setUTCDate(d.getUTCDate() + days)
  return d
}

const INCOME_KEYWORDS = ['salario', 'salário', 'recebi', 'freelance', 'freela', 'pix recebido', 'bonus', 'bônus', 'dividendo', 'rendimento', 'reembolso', 'receitas', 'outras receitas', 'outra receitas', 'entrada', 'entradas']

/**
 * @param {string} input
 * @param {object} [options]
 * @param {string} [options.referenceDate] - Data de referencia YYYY-MM-DD (default: hoje UTC).
 * @param {Array<{id: string, name: string}>} [options.cards]
 * @param {Array<{id: string, name: string, type?: string}>} [options.categories]
 */
export function parseNaturalLanguageTransaction(input, {
  referenceDate = new Date().toISOString().slice(0, 10),
  cards = [],
  categories = []
} = {}) {
  const original = String(input || '').trim()
  if (!original) return null

  const baseDate = new Date(`${referenceDate}T00:00:00.000Z`)
  let working = original

  // 1. Valor monetario (aceita 42,50 | 42.50 | R$ 42,50 | 1.200,00 | 50)
  const amountRegex = /(?:r\$\s*)?(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)(?!\s*x\b)/i
  const amountMatch = amountRegex.exec(working)
  let amount = null
  if (amountMatch) {
    const raw = amountMatch[1]
    const normalizedNum = raw.includes(',')
      ? raw.replace(/\./g, '').replace(',', '.')
      : raw.includes('.') && /\.\d{3}$/.test(raw)
        ? raw.replace(/\./g, '')
        : raw
    const parsed = Number(normalizedNum)
    if (Number.isFinite(parsed) && parsed > 0) {
      amount = Math.round(parsed * 100) / 100
      working = working.replace(amountMatch[0], ' ')
    }
  }

  // Parcelamento explícito no formato "3x" ou "em 3x".
  const installmentMatch = /\b(?:em\s*)?(\d{1,3})\s*x\b/i.exec(working)
  const installmentCount = installmentMatch ? Number(installmentMatch[1]) : 1
  if (installmentMatch) working = working.replace(installmentMatch[0], ' ')

  // 2. Data relativa ou explicita (dd/mm ou dd/mm/yyyy)
  let date = referenceDate
  const normalizedWorking = normalizeText(working)
  if (/\banteontem\b/.test(normalizedWorking)) {
    date = toIsoDate(addDays(baseDate, -2))
    working = working.replace(/\banteontem\b/i, ' ')
  } else if (/\bontem\b/.test(normalizedWorking)) {
    date = toIsoDate(addDays(baseDate, -1))
    working = working.replace(/\bontem\b/i, ' ')
  } else if (/\bhoje\b/.test(normalizedWorking)) {
    date = referenceDate
    working = working.replace(/\bhoje\b/i, ' ')
  } else {
    const dateMatch = /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?\b/.exec(working)
    if (dateMatch) {
      const day = String(dateMatch[1]).padStart(2, '0')
      const month = String(dateMatch[2]).padStart(2, '0')
      const year = dateMatch[3] || String(baseDate.getUTCFullYear())
      date = `${year}-${month}-${day}`
      working = working.replace(dateMatch[0], ' ')
    }
  }

  // 3. Cartao de credito pelo nome
  let creditCardId = null
  let workingNorm = normalizeText(working)
  for (const card of cards) {
    const cardNameNorm = normalizeText(card?.name)
    if (cardNameNorm && workingNorm.includes(cardNameNorm)) {
      creditCardId = card.id
      const esc = card.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      working = working.replace(new RegExp(esc, 'i'), ' ')
      workingNorm = normalizeText(working)
      break
    }
  }

  // 4. Tipo (receita vs despesa)
  const fullNorm = normalizeText(original)
  const type = INCOME_KEYWORDS.some((kw) => fullNorm.includes(normalizeText(kw)))
    ? 'income'
    : 'expense'

  // 5. Sugestao de categoria pelo nome
  let categoryId = null
  for (const cat of categories) {
    if (cat?.type && cat.type !== type) continue
    const catNameNorm = normalizeText(cat?.name)
    if (catNameNorm && fullNorm.includes(catNameNorm)) {
      categoryId = cat.id
      break
    }
  }

  // 6. Descricao limpa
  const description = working
    .split(/(?<=\s)-(?=\s)/)
    .map((part) => part.trim())
    .filter(Boolean)
    .join(' ') || original

  return {
    description: description.charAt(0).toUpperCase() + description.slice(1),
    amount,
    date,
    installmentCount: installmentCount >= 2 && installmentCount <= 120 ? installmentCount : 1,
    type,
    creditCardId,
    creditCardName: cards.find((card) => card?.id === creditCardId)?.name || null,
    categoryId
  }
}
