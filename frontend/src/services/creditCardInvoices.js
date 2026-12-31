// Regras de ciclo de fatura espelhadas em
// backend/src/services/creditCardInvoiceService.js: a compra entra na fatura
// cujo fechamento é o primeiro dia de fechamento do cartão na/after a data da
// compra, e o vencimento cai no dia de vencimento (mês seguinte quando o dia
// de vencimento é menor ou igual ao de fechamento). Manter as duas em sincronia.

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/

function parseDateOnly(value) {
  const match = DATE_RE.exec(String(value || ''))
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const date = new Date(Date.UTC(year, month - 1, day))
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null
  return { year, monthIndex: year * 12 + (month - 1), day }
}

function dateAtMonthDay(monthIndexValue, day) {
  const year = Math.floor(monthIndexValue / 12)
  const month = (monthIndexValue % 12) + 1
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate()
  return `${year}-${String(month).padStart(2, '0')}-${String(Math.min(day, lastDay)).padStart(2, '0')}`
}

function addDays(dateString, days) {
  const date = new Date(`${dateString}T00:00:00.000Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

function validDay(value) {
  const day = Number(value)
  return Number.isInteger(day) && day >= 1 && day <= 31 ? day : null
}

export function getInvoicePeriodFor(purchaseDate, card) {
  const parsed = parseDateOnly(purchaseDate)
  const closingDay = validDay(card?.closingDay)
  const dueDay = validDay(card?.dueDay)
  if (!parsed || closingDay === null || dueDay === null) return null

  const closeMonth = parsed.day <= closingDay ? parsed.monthIndex : parsed.monthIndex + 1
  const periodEnd = dateAtMonthDay(closeMonth, closingDay)
  const previousEnd = dateAtMonthDay(closeMonth - 1, closingDay)
  const dueMonth = dueDay <= closingDay ? closeMonth + 1 : closeMonth
  return {
    periodStart: addDays(previousEnd, 1),
    periodEnd,
    dueDate: dateAtMonthDay(dueMonth, dueDay)
  }
}

const MONTH_NAMES = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'
]

// Rótulo da fatura pelo período: se o ciclo cruza meses, mostra os dois
// ("novembro/dezembro de 2026"); no mesmo mês, só um ("dezembro de 2026").
export function getInvoicePeriodLabel(invoice) {
  const start = parseDateOnly(invoice?.periodStart)
  const end = parseDateOnly(invoice?.periodEnd)
  if (!end) return ''
  const endYear = Math.floor(end.monthIndex / 12)
  const endMonthName = MONTH_NAMES[end.monthIndex % 12]
  if (!start || start.monthIndex === end.monthIndex) return `${endMonthName} de ${endYear}`
  const startYear = Math.floor(start.monthIndex / 12)
  const startMonthName = MONTH_NAMES[start.monthIndex % 12]
  if (startYear === endYear) return `${startMonthName}/${endMonthName} de ${endYear}`
  return `${startMonthName} de ${startYear}/${endMonthName} de ${endYear}`
}

// Versão curta ("nov/dez") para listas compactas.
export function getInvoicePeriodShortLabel(invoice) {
  const start = parseDateOnly(invoice?.periodStart)
  const end = parseDateOnly(invoice?.periodEnd)
  if (!end) return ''
  const short = name => name.slice(0, 3)
  const endName = MONTH_NAMES[end.monthIndex % 12]
  if (!start || start.monthIndex === end.monthIndex) return short(endName)
  return `${short(MONTH_NAMES[start.monthIndex % 12])}/${short(endName)}`
}

export function getCardShortLabel(card) {
  if (!card?.name) return 'Cartão'
  return card.lastFour ? `${card.name} •••• ${card.lastFour}` : card.name
}

export function getCardOptionLabel(card) {
  const label = getCardShortLabel(card)
  const closingDay = validDay(card?.closingDay)
  const dueDay = validDay(card?.dueDay)
  if (closingDay === null || dueDay === null) return label
  return `${label} · fecha dia ${closingDay}, vence dia ${dueDay}`
}

export function daysBetween(fromDate, toDate) {
  const from = parseDateOnly(fromDate)
  const to = parseDateOnly(toDate)
  if (!from || !to) return null
  return Math.round((Date.UTC(to.year, to.monthIndex % 12, to.day) - Date.UTC(from.year, from.monthIndex % 12, from.day)) / 86400000)
}

export function getInvoiceDueHint(invoice, today) {
  if (!invoice?.dueDate) return ''
  if (invoice.status === 'paid') return ''
  const todayStr = today || new Date().toISOString().slice(0, 10)
  if (invoice.status === 'open') {
    const days = daysBetween(todayStr, invoice.periodEnd)
    if (days === null) return ''
    if (days < 0) return 'fecha hoje'
    if (days === 0) return 'fecha hoje'
    return days === 1 ? 'fecha amanhã' : `fecha em ${days} dias`
  }
  const days = daysBetween(todayStr, invoice.dueDate)
  if (days === null) return ''
  if (days < 0) return days === -1 ? 'vencida ontem' : `vencida há ${Math.abs(days)} dias`
  if (days === 0) return 'vence hoje'
  return days === 1 ? 'vence amanhã' : `vence em ${days} dias`
}

export function summarizeInvoices(invoices) {
  const empty = () => ({ count: 0, totalCents: 0, total: 0 })
  const summary = { open: empty(), closed: empty(), paid: empty(), nextDueInvoice: null }
  let nextDue = null
  for (const invoice of invoices || []) {
    const bucket = summary[invoice.status]
    if (!bucket) continue
    bucket.count += 1
    bucket.totalCents += Math.round(Number(invoice.total || 0) * 100)
    if (invoice.status !== 'paid') {
      if (!nextDue || invoice.dueDate < nextDue.dueDate || (invoice.dueDate === nextDue.dueDate && invoice.periodEnd < nextDue.periodEnd)) {
        nextDue = invoice
      }
    }
  }
  for (const bucket of [summary.open, summary.closed, summary.paid]) bucket.total = bucket.totalCents / 100
  summary.nextDueInvoice = nextDue
  return summary
}
