import { roundMoney } from './calculations.js'
import { shiftMonth } from './dashboardSummary.js'
import { generateBillOccurrences } from './recurringOccurrences.js'

/**
 * Projeta os gastos mensais (despesas agendadas + contas recorrentes pendentes)
 * para uma janela de `months` meses a partir de `startMonth` (inclusive).
 */
export function getFutureMonthsForecast(
  transactions,
  recurringBills,
  categories,
  startMonth,
  months = 12
) {
  const count = Math.max(1, Math.trunc(Number(months) || 12))
  const txList = Array.isArray(transactions) ? transactions : []
  const bills = Array.isArray(recurringBills) ? recurringBills : []
  const categoryMap = new Map(
    (Array.isArray(categories) ? categories : []).map(cat => [cat.id, cat])
  )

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
    for (const tx of txList) {
      if (tx?.type === 'income' && String(tx?.date || '').startsWith(month)) {
        incomeCents += Math.round((Number(tx.amount) || 0) * 100)
      }
      if (tx?.type !== 'expense') continue
      const dateStr = String(tx?.date || '')
      if (!dateStr.startsWith(month)) continue

      const amount = Number(tx.amount) || 0
      const cents = Math.round(amount * 100)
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
