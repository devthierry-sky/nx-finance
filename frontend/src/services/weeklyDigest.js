/**
 * Gerador do resumo semanal (in-app ou e-mail).
 */

const toCents = (value) => Math.round(Math.abs(Number(value) || 0) * 100)
const fromCents = (cents) => Math.round(cents) / 100

/**
 * @param {object} params
 * @param {number} params.lastWeekExpenses
 * @param {number} params.lastWeekIncome
 * @param {Array<{name: string, daysUntilDue: number, amount: number}>} [params.upcomingBills]
 * @param {Array<{categoryName: string, percentUsed: number}>} [params.budgets]
 */
export function buildWeeklyDigest({
  lastWeekExpenses = 0,
  lastWeekIncome = 0,
  upcomingBills = [],
  budgets = []
} = {}) {
  const expensesCents = toCents(lastWeekExpenses)
  const incomeCents = toCents(lastWeekIncome)

  const dueSoon = upcomingBills
    .filter((b) => Number(b.daysUntilDue) >= 0 && Number(b.daysUntilDue) <= 7)
    .sort((a, b) => a.daysUntilDue - b.daysUntilDue)

  const riskyBudgets = budgets
    .filter((b) => Number(b.percentUsed) >= 80)
    .sort((a, b) => b.percentUsed - a.percentUsed)

  const parts = [`Semana passada: R$ ${fromCents(expensesCents).toFixed(2).replace('.', ',')} gastos`]
  if (dueSoon.length > 0) {
    parts.push(`${dueSoon[0].name} vence em ${dueSoon[0].daysUntilDue} dia(s)`)
  }
  if (riskyBudgets.length > 0) {
    parts.push(`${riskyBudgets.length} orçamento(s) acima de 80%`)
  }

  return {
    lastWeekExpenses: fromCents(expensesCents),
    lastWeekIncome: fromCents(incomeCents),
    dueSoonCount: dueSoon.length,
    nextBill: dueSoon[0] || null,
    riskyBudgetsCount: riskyBudgets.length,
    riskyBudgets,
    summaryText: parts.join(' | ')
  }
}
