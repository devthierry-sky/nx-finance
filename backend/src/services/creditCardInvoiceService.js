import { prisma } from '../lib/prisma.js'
import { assertActor } from '../lib/scoping.js'

const MONTH_RE = /^(\d{4})-(0[1-9]|1[0-2])$/
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

function monthIndex(value) {
  const match = MONTH_RE.exec(value || '')
  if (!match) throw Object.assign(new Error('Período inválido.'), { statusCode: 400, code: 'INVALID_INVOICE_PERIOD' })
  return Number(match[1]) * 12 + Number(match[2]) - 1
}

function monthString(index) {
  const year = Math.floor(index / 12)
  const month = index % 12 + 1
  return `${year}-${String(month).padStart(2, '0')}`
}

function dateAtMonthDay(index, day) {
  const year = Math.floor(index / 12)
  const month = index % 12 + 1
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate()
  return `${year}-${String(month).padStart(2, '0')}-${String(Math.min(day, lastDay)).padStart(2, '0')}`
}

function addDays(dateString, days) {
  const date = new Date(`${dateString}T00:00:00.000Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

function dateOnly(value) {
  return value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10)
}

function dueDateFor(periodMonth, card) {
  const dueMonth = Number(card.dueDay) <= Number(card.closingDay) ? periodMonth + 1 : periodMonth
  return dateAtMonthDay(dueMonth, Number(card.dueDay))
}

function invoicePeriodFor(purchaseDate, card) {
  const date = dateOnly(purchaseDate)
  const purchaseMonth = monthIndex(date.slice(0, 7))
  const purchaseDay = Number(date.slice(8, 10))
  const closeMonth = purchaseDay <= Number(card.closingDay) ? purchaseMonth : purchaseMonth + 1
  const periodEnd = dateAtMonthDay(closeMonth, Number(card.closingDay))
  const previousEnd = dateAtMonthDay(closeMonth - 1, Number(card.closingDay))
  return {
    periodMonth: closeMonth,
    periodStart: addDays(previousEnd, 1),
    periodEnd,
    dueDate: dueDateFor(closeMonth, card)
  }
}

function saoPauloToday(now) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(now)
}

export async function listCreditCardInvoices(actor, { from, to, now = new Date(), db = prisma } = {}) {
  assertActor(actor)
  const currentMonth = monthIndex(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit' }).format(now))
  const fromIndex = from ? monthIndex(from) : currentMonth - 12
  const toIndex = to ? monthIndex(to) : currentMonth + 1
  if (toIndex < fromIndex || toIndex - fromIndex > 36) {
    throw Object.assign(new Error('O intervalo deve ter no máximo 37 meses.'), { statusCode: 400, code: 'INVALID_INVOICE_RANGE' })
  }

  const cards = await db.creditCard.findMany({ where: { userId: actor.userId }, orderBy: { createdAt: 'asc' } })
  if (!cards.length) return []
  const cardById = new Map(cards.map(card => [card.id, card]))
  const startDate = new Date(`${dateAtMonthDay(fromIndex - 1, 1)}T00:00:00.000Z`)
  const endDate = new Date(`${dateAtMonthDay(toIndex + 1, 1)}T00:00:00.000Z`)
  const transactions = await db.transaction.findMany({
    where: {
      userId: actor.userId,
      creditCardId: { in: cards.map(card => card.id) },
      type: 'expense',
      date: { gte: startDate, lt: endDate }
    },
    select: { id: true, creditCardId: true, description: true, amount: true, date: true },
    orderBy: { date: 'asc' }
  })

  const invoiceMap = new Map()
  for (const transaction of transactions) {
    const card = cardById.get(transaction.creditCardId)
    if (!card) continue
    const period = invoicePeriodFor(transaction.date, card)
    if (period.periodMonth < fromIndex || period.periodMonth > toIndex) continue
    const key = `${card.id}:${period.periodEnd}`
    let invoice = invoiceMap.get(key)
    if (!invoice) {
      invoice = {
        creditCardId: card.id,
        cardName: card.name,
        cardColor: card.color,
        periodStart: period.periodStart,
        periodEnd: period.periodEnd,
        dueDate: period.dueDate,
        totalCents: 0,
        transactions: []
      }
      invoiceMap.set(key, invoice)
    }
    const cents = Math.round(Number(transaction.amount) * 100)
    invoice.totalCents += cents
    invoice.transactions.push({
      id: transaction.id,
      description: transaction.description,
      date: dateOnly(transaction.date),
      amount: cents / 100
    })
  }

  const rows = [...invoiceMap.values()]
  if (!rows.length) return []
  const paidStates = await db.creditCardInvoice.findMany({
    where: {
      userId: actor.userId,
      creditCardId: { in: cards.map(card => card.id) },
      periodEnd: { gte: new Date(`${rows.map(row => row.periodEnd).sort()[0]}T00:00:00.000Z`), lte: new Date(`${rows.map(row => row.periodEnd).sort().at(-1)}T00:00:00.000Z`) }
    },
    select: { creditCardId: true, periodEnd: true, paidAt: true }
  })
  const paidByKey = new Map(paidStates.map(row => [`${row.creditCardId}:${dateOnly(row.periodEnd)}`, row.paidAt]))
  const today = saoPauloToday(now)
  return rows.map(row => {
    const paidAt = paidByKey.get(`${row.creditCardId}:${row.periodEnd}`) || null
    return {
      ...row,
      total: row.totalCents / 100,
      totalCents: undefined,
      status: paidAt ? 'paid' : row.periodEnd < today ? 'closed' : 'open',
      paidAt
    }
  }).sort((a, b) => b.periodEnd.localeCompare(a.periodEnd) || a.cardName.localeCompare(b.cardName, 'pt-BR'))
}

export async function setCreditCardInvoicePaid(actor, { creditCardId, periodEnd, paid, now = new Date(), db = prisma } = {}) {
  assertActor(actor)
  if (typeof periodEnd !== 'string' || !DATE_RE.test(periodEnd) || !Number.isFinite(Date.parse(`${periodEnd}T00:00:00.000Z`))) {
    throw Object.assign(new Error('Data de fechamento inválida.'), { statusCode: 400, code: 'INVALID_INVOICE_DATE' })
  }
  const card = await db.creditCard.findFirst({ where: { id: creditCardId, userId: actor.userId } })
  if (!card) throw Object.assign(new Error('Fatura não encontrada.'), { statusCode: 404, code: 'INVOICE_NOT_FOUND' })
  const invoiceRows = await listCreditCardInvoices(actor, {
    from: monthString(monthIndex(periodEnd.slice(0, 7)) - 1),
    to: monthString(monthIndex(periodEnd.slice(0, 7)) + 1), now, db
  })
  const invoice = invoiceRows.find(row => row.creditCardId === card.id && row.periodEnd === periodEnd)
  if (!invoice) throw Object.assign(new Error('Fatura não encontrada.'), { statusCode: 404, code: 'INVOICE_NOT_FOUND' })
  if (paid && invoice.status === 'open') {
    throw Object.assign(new Error('Só é possível marcar como paga uma fatura fechada.'), { statusCode: 409, code: 'INVOICE_NOT_CLOSED' })
  }
  if (!paid) {
    await db.creditCardInvoice.deleteMany({ where: { userId: actor.userId, creditCardId: card.id, periodEnd: new Date(`${periodEnd}T00:00:00.000Z`) } })
    return { paidAt: null }
  }
  const result = await db.creditCardInvoice.upsert({
    where: { creditCardId_periodEnd: { creditCardId: card.id, periodEnd: new Date(`${periodEnd}T00:00:00.000Z`) } },
    create: {
      userId: actor.userId,
      creditCardId: card.id,
      periodStart: new Date(`${invoice.periodStart}T00:00:00.000Z`),
      periodEnd: new Date(`${invoice.periodEnd}T00:00:00.000Z`),
      dueDate: new Date(`${invoice.dueDate}T00:00:00.000Z`),
      paidAt: now
    },
    update: { paidAt: now }
  })
  return { paidAt: result.paidAt }
}

export const creditCardInvoiceInternals = { monthIndex, dateAtMonthDay, invoicePeriodFor }
