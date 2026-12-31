import { getCurrentMonthYear } from '../utils/formatters.js'
import { getTotalByType, roundMoney } from './calculations.js'
import { generateBillOccurrences } from './recurringOccurrences.js'

const MONTH_RE = /^(\d{4})-(0[1-9]|1[0-2])$/

export function shiftMonth(monthYear, delta) {
  const match = MONTH_RE.exec(String(monthYear || ''))
  if (!match) return getCurrentMonthYear()

  const date = new Date(Number(match[1]), Number(match[2]) - 1, 1)
  const step = Number.isFinite(Number(delta)) ? Math.trunc(Number(delta)) : 0
  date.setMonth(date.getMonth() + step)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
}

function cardInvoicePaymentsInMonth(invoicePayments, monthYear) {
  const cents = (invoicePayments || [])
    .filter(payment => payment?.paidMonth === monthYear)
    .reduce((sum, payment) => sum + Math.round((Number(payment.amount) || 0) * 100), 0)
  return roundMoney(cents / 100)
}

function balanceAfterCardPayments(transactions, invoicePayments) {
  const txList = Array.isArray(transactions) ? transactions : []
  const income = getTotalByType(txList, 'income')
  const nonCardExpenses = txList
    .filter(transaction => transaction.type === 'expense' && !transaction.creditCardId)
    .reduce((sum, transaction) => sum + Math.round((Number(transaction.amount) || 0) * 100), 0)
  const paidInvoices = (invoicePayments || [])
    .reduce((sum, payment) => sum + Math.round((Number(payment.amount) || 0) * 100), 0)

  return roundMoney(income - (nonCardExpenses + paidInvoices) / 100)
}

export function getMonthTotals(transactions, monthYear, invoicePayments = []) {
  if (!monthYear) return { income: 0, expense: 0, balance: 0 }

  const monthTransactions = (transactions || []).filter(transaction =>
    String(transaction?.date || '').startsWith(monthYear)
  )
  const income = getTotalByType(monthTransactions, 'income')
  const expense = getTotalByType(monthTransactions, 'expense')
  const cardPayments = cardInvoicePaymentsInMonth(invoicePayments, monthYear)
  const nonCardExpensesCents = monthTransactions
    .filter(transaction => transaction.type === 'expense' && !transaction.creditCardId)
    .reduce((sum, transaction) => sum + Math.round((Number(transaction.amount) || 0) * 100), 0)

  return {
    income,
    expense,
    cardPayments,
    balance: roundMoney(income - nonCardExpensesCents / 100 - cardPayments)
  }
}

export function getAccumulatedCashBalance(transactions, invoicePayments = []) {
  return balanceAfterCardPayments(transactions, invoicePayments)
}

export function getComparison(current, previous, previousMonthLabel = 'mês anterior') {
  const cur = Number(current) || 0
  const prev = Number(previous) || 0

  if (prev <= 0) {
    return {
      direction: 'none',
      changePercent: null,
      label: cur > 0 ? 'Sem base no mês anterior' : 'Sem variação'
    }
  }

  const rounded = Math.round(((cur - prev) / prev) * 1000) / 10

  if (rounded === 0) {
    return {
      direction: 'flat',
      changePercent: 0,
      label: 'Estável vs. mês anterior'
    }
  }

  const absolute = Math.abs(rounded)
  const formatted = Number.isInteger(absolute)
    ? String(absolute)
    : absolute.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })

  return {
    direction: rounded > 0 ? 'up' : 'down',
    changePercent: rounded,
    label: `${formatted}% vs. ${previousMonthLabel}`
  }
}

export function getTrendTone(metric, direction) {
  if (direction === 'flat' || direction === 'none') return 'neutral'
  if (metric === 'expense') return direction === 'down' ? 'good' : 'bad'
  return direction === 'up' ? 'good' : 'bad'
}

export function getSavingsRate(income, balance) {
  const incomeValue = Number(income) || 0
  if (incomeValue <= 0) return null
  return Math.round(((Number(balance) || 0) / incomeValue) * 100)
}

export function getMonthlyTrend(transactions, endMonth, months = 6, invoicePayments = []) {
  const count = Math.max(1, Math.trunc(Number(months) || 6))
  return Array.from({ length: count }, (_, index) => {
    const month = shiftMonth(endMonth, index - (count - 1))
    return { month, ...getMonthTotals(transactions, month, invoicePayments) }
  })
}

export function getFutureExpensesTrend(transactions, recurringBills, startMonth, months = 6) {
  const count = Math.max(1, Math.trunc(Number(months) || 6))
  const bills = Array.isArray(recurringBills) ? recurringBills : []
  const txList = Array.isArray(transactions) ? transactions : []

  return Array.from({ length: count }, (_, index) => {
    const month = shiftMonth(startMonth, index + 1)
    const [yearStr, monthStr] = month.split('-')
    const lastDay = new Date(Number(yearStr), Number(monthStr), 0).getDate()
    const periodStart = `${month}-01`
    const periodEnd = `${month}-${String(lastDay).padStart(2, '0')}`

    const scheduled = getMonthTotals(txList, month).expense
    let recurringCents = 0

    for (const bill of bills) {
      const occurrences = generateBillOccurrences(bill, periodStart, periodEnd, txList)
      for (const occ of occurrences) {
        if (occ.status !== 'paid') {
          recurringCents += Math.round((Number(occ.amount) || 0) * 100)
        }
      }
    }

    const recurring = roundMoney(recurringCents / 100)
    const expense = roundMoney(scheduled + recurring)
    return { month, expense, scheduled, recurring }
  })
}

export function getRecentTransactionsForMonth(transactions, monthYear, limit = 6) {
  const max = Math.max(0, Math.trunc(Number(limit) || 0))
  if (!monthYear || max === 0) return []

  return (transactions || [])
    .filter(transaction => String(transaction?.date || '').startsWith(monthYear))
    .sort((a, b) => {
      const dateCmp = String(b.date || '').localeCompare(String(a.date || ''))
      if (dateCmp !== 0) return dateCmp

      const createdCmp = String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
      if (createdCmp !== 0) return createdCmp

      return String(b.id || '').localeCompare(String(a.id || ''))
    })
    .slice(0, max)
}
