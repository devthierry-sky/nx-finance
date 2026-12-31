const DATE_RE = /^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/
const MAX_INSTALLMENTS = 120
const INSTALLMENT_SUFFIX_RE = /\s\(\d+\/\d+\)$/

export function hasInstallmentSuffix(description) {
  return INSTALLMENT_SUFFIX_RE.test(String(description || '').trim())
}

/**
 * Gera as datas mensais (YYYY-MM-DD) das parcelas: a primeira é no mês
 * seguinte à data inicial (a compra) e a última é a data final (inclusive),
 * preservando o dia original e ajustando para o último dia em meses menores.
 * Ex.: compra em 09/05/2026 parcelada até 09/05/2027 = 12 parcelas
 * (09/06/2026 … 09/05/2027).
 */
export function buildMonthlyInstallmentDates(startDate, endDate) {
  const startMatch = DATE_RE.exec(String(startDate || ''))
  if (!startMatch) return []

  if (!endDate) return [startDate]

  const endMatch = DATE_RE.exec(String(endDate || ''))
  if (!endMatch || endDate <= startDate) return []

  const startYear = Number(startMatch[1])
  const startMonthIndex = Number(startMatch[2]) - 1
  const preferredDay = Number(startMatch[3])

  const dates = []
  for (let offset = 1; offset <= MAX_INSTALLMENTS; offset++) {
    const totalMonths = startMonthIndex + offset
    const year = startYear + Math.floor(totalMonths / 12)
    const monthIndex = totalMonths % 12
    const lastDay = new Date(year, monthIndex + 1, 0).getDate()
    const day = Math.min(preferredDay, lastDay)
    const dateStr = `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`

    if (dateStr > endDate) break
    dates.push(dateStr)
  }

  return dates
}

export function buildMonthlyInstallmentDatesByCount(startDate, count) {
  const match = DATE_RE.exec(String(startDate || ''))
  const total = Math.trunc(Number(count))
  if (!match || total < 1 || total > MAX_INSTALLMENTS) return []

  const year = Number(match[1])
  const monthIndex = Number(match[2]) - 1 + total
  const targetYear = year + Math.floor(monthIndex / 12)
  const targetMonth = monthIndex % 12
  const preferredDay = Number(match[3])
  const lastDay = new Date(targetYear, targetMonth + 1, 0).getDate()
  const endDate = `${targetYear}-${String(targetMonth + 1).padStart(2, '0')}-${String(Math.min(preferredDay, lastDay)).padStart(2, '0')}`
  return buildMonthlyInstallmentDates(startDate, endDate)
}

/**
 * Formata a descrição da parcela garantindo o limite de 100 caracteres do backend.
 */
export function formatInstallmentDescription(description, index, total) {
  const base = String(description || '').trim()
  if (total <= 1) return base
  const suffix = ` (${index + 1}/${total})`
  const maxBaseLength = 100 - suffix.length
  const clipped = base.length > maxBaseLength ? base.slice(0, maxBaseLength).trimEnd() : base
  return `${clipped}${suffix}`
}
