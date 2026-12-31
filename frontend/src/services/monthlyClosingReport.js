/**
 * Gerador de dados para o modo "Fechamento do mes" (relatorio executivo mensal).
 */

const toCents = (value) => Math.round((Number(value) || 0) * 100)
const fromCents = (cents) => Math.round(cents) / 100

/**
 * @param {object} params
 * @param {string} params.monthYear
 * @param {Array<{type: string, amount: number, categoryId?: string}>} params.transactions
 * @param {Record<string, string>} [params.categoryNames]
 * @param {number} [params.sixMonthAvgExpense=0]
 * @param {number} [params.investmentsTotal=0]
 * @param {number} [params.cashBalance=0]
 */
export function buildMonthlyClosingReport({
  monthYear,
  transactions = [],
  categoryNames = {},
  sixMonthAvgExpense = 0,
  investmentsTotal = 0,
  cashBalance = 0
}) {
  let incomeCents = 0
  let expenseCents = 0
  let investmentCents = 0
  const expenseByCategory = new Map()

  for (const tx of transactions) {
    const amountCents = Math.abs(toCents(tx.amount))
    if (tx.type === 'income') {
      incomeCents += amountCents
    } else if (tx.type === 'expense') {
      expenseCents += amountCents
      const key = tx.categoryId || '__uncategorized__'
      expenseByCategory.set(key, (expenseByCategory.get(key) || 0) + amountCents)
    } else if (tx.type === 'investment') {
      investmentCents += amountCents
    }
  }

  const netCents = incomeCents - expenseCents - investmentCents
  const savingsRate = incomeCents > 0
    ? Math.round(((incomeCents - expenseCents) / incomeCents) * 1000) / 10
    : 0

  const topCategories = [...expenseByCategory.entries()]
    .map(([categoryId, cents]) => ({
      categoryId,
      name: categoryId === '__uncategorized__' ? 'Sem categoria' : (categoryNames[categoryId] || 'Categoria'),
      amount: fromCents(cents),
      sharePercent: expenseCents > 0 ? Math.round((cents / expenseCents) * 1000) / 10 : 0
    }))
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 3)

  const avgExpenseCents = Math.max(toCents(sixMonthAvgExpense), 0)
  const expenseVsSixMonthAvgPercent = avgExpenseCents > 0
    ? Math.round(((expenseCents - avgExpenseCents) / avgExpenseCents) * 1000) / 10
    : null

  return {
    monthYear,
    income: fromCents(incomeCents),
    expenses: fromCents(expenseCents),
    investments: fromCents(investmentCents),
    netResult: fromCents(netCents),
    savingsRate,
    topCategories,
    sixMonthAvgExpense: fromCents(avgExpenseCents),
    expenseVsSixMonthAvgPercent,
    netWorth: fromCents(toCents(cashBalance) + toCents(investmentsTotal))
  }
}
