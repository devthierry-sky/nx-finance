import { roundMoney } from './calculations.js'
import { shiftMonth } from './dashboardSummary.js'
import { generateBillOccurrences } from './recurringOccurrences.js'

/**
 * Projeta receitas e despesas mensais (agendadas, faturas e contas recorrentes
 * pendentes) para uma janela de `months` meses a partir de `startMonth` (inclusive).
 */
export function getFutureMonthsForecast(
  transactions,
  recurringBills,
  categories,
  startMonth,
  months = 12,
  creditCards = []
) {
  const count = Math.max(1, Math.trunc(Number(months) || 12))
  const txList = Array.isArray(transactions) ? transactions : []
  const bills = Array.isArray(recurringBills) ? recurringBills : []
  const categoryMap = new Map(
    (Array.isArray(categories) ? categories : []).map(cat => [cat.id, cat])
  )
  const cardMap = new Map((Array.isArray(creditCards) ? creditCards : []).map(card => [card.id, card]))

  return Array.from({ length: count }, (_, index) => {
    const month = shiftMonth(startMonth, index)
    const [yearStr, monthStr] = month.split('-')
    const lastDay = new Date(Number(yearStr), Number(monthStr), 0).getDate()
    const periodStart = `${month}-01`
    const periodEnd = `${month}-${String(lastDay).padStart(2, '0')}`

    const items = []
    let scheduledCents = 0
    let recurringCents = 0

    let incomeCents = 0
    const cardInvoices = new Map()
    for (const tx of txList) {
      const dateStr = String(tx?.date || '')
      if (tx?.type === 'income' && dateStr.startsWith(month)) {
        const cents = Math.round((Number(tx.amount) || 0) * 100)
        incomeCents += cents
        const category = tx.categoryId ? categoryMap.get(tx.categoryId) : null
        items.push({
          id: tx.id,
          date: dateStr,
          description: tx.description || 'Receita',
          categoryId: tx.categoryId || null,
          categoryName: tx.category?.name || category?.name || 'Sem categoria',
          categoryColor: tx.category?.color || category?.color || null,
          amount: roundMoney(cents / 100),
          source: 'income'
        })
      }
      if (tx?.type !== 'expense') continue
      const amount = Number(tx.amount) || 0
      const cents = Math.round(amount * 100)
      if (tx.creditCardId) {
        const card = cardMap.get(tx.creditCardId)
        if (!card) continue
        const dueDate = getCreditCardDueDate(dateStr, card)
        if (!dueDate.startsWith(month)) continue
        const existing = cardInvoices.get(card.id) || { card, dueDate, cents: 0 }
        existing.cents += cents
        cardInvoices.set(card.id, existing)
        continue
      }
      if (!dateStr.startsWith(month)) continue
      scheduledCents += cents

      const category = tx.categoryId ? categoryMap.get(tx.categoryId) : null
      items.push({
        id: tx.id,
        date: dateStr,
        description: tx.description || 'Despesa',
        categoryId: tx.categoryId || null,
        categoryName: tx.category?.name || category?.name || 'Sem categoria',
        categoryColor: tx.category?.color || category?.color || null,
        amount: roundMoney(cents / 100),
        source: tx.recurringBillId ? 'recurring' : 'scheduled'
      })
    }

    for (const { card, dueDate, cents } of cardInvoices.values()) {
      scheduledCents += cents
      items.push({
        id: `card-invoice-${card.id}-${month}`,
        date: dueDate,
        description: `Fatura do cartão ${card.name}`,
        categoryId: null,
        categoryName: `Fatura · fecha dia ${card.closingDay}, vence dia ${card.dueDay}`,
        categoryColor: card.color || null,
        amount: roundMoney(cents / 100),
        source: 'credit-card'
      })
    }

    for (const bill of bills) {
      const occurrences = generateBillOccurrences(bill, periodStart, periodEnd, txList)
      for (const occ of occurrences) {
        if (occ.status === 'paid') continue
        const amount = Number(occ.amount) || 0
        const cents = Math.round(amount * 100)
        recurringCents += cents

        const category = occ.categoryId ? categoryMap.get(occ.categoryId) : null
        items.push({
          id: occ.id,
          date: occ.dueDate,
          description: occ.description || 'Conta recorrente',
          categoryId: occ.categoryId || null,
          categoryName: occ.category?.name || category?.name || 'Sem categoria',
          categoryColor: occ.category?.color || category?.color || null,
          amount: roundMoney(cents / 100),
          source: 'recurring'
        })
      }
    }

    items.sort((a, b) => {
      const dateCmp = String(b.date || '').localeCompare(String(a.date || ''))
      if (dateCmp !== 0) return dateCmp
      return String(a.description || '').localeCompare(String(b.description || ''), 'pt-BR')
    })

    const scheduledTotal = roundMoney(scheduledCents / 100)
    const recurringTotal = roundMoney(recurringCents / 100)
    const total = roundMoney((scheduledCents + recurringCents) / 100)
    const incomeTotal = roundMoney(incomeCents / 100)
    const projectedBalance = roundMoney(incomeTotal - total)

    return {
      month,
      total,
      incomeTotal,
      projectedBalance,
      scheduledTotal,
      recurringTotal,
      items
    }
  })
}

export function getCreditCardDueDate(purchaseDate, card) {
  const [year, month, day] = String(purchaseDate).slice(0, 10).split('-').map(Number)
  const closingDay = Number(card?.closingDay)
  const dueDay = Number(card?.dueDay)
  if (!year || !month || !day || !closingDay || !dueDay) return ''
  const closingMonth = day <= closingDay ? `${year}-${String(month).padStart(2, '0')}` : shiftMonth(`${year}-${String(month).padStart(2, '0')}`, 1)
  const dueMonth = dueDay <= closingDay ? shiftMonth(closingMonth, 1) : closingMonth
  const [dueYear, dueMonthNumber] = dueMonth.split('-').map(Number)
  const dueLastDay = new Date(Date.UTC(dueYear, dueMonthNumber, 0)).getUTCDate()
  return `${dueMonth}-${String(Math.min(dueDay, dueLastDay)).padStart(2, '0')}`
}
