/**
 * Insights pessoais:
 * - Comparativo "Voce vs. voce mesmo" (mes atual vs. media dos ultimos 3 meses)
 * - "Saldo livre para gastar hoje" (orcamento diario seguro ate o fim do mes)
 */

const toCents = (value) => Math.round((Number(value) || 0) * 100)
const fromCents = (cents) => Math.round(cents) / 100

/**
 * Compara o gasto atual por categoria com a media dos ultimos meses.
 */
export function buildSelfComparisonInsights({
  currentByCategory = {},
  previousMonthsAvgByCategory = {},
  categoryNames = {},
  minDiffPercent = 5
}) {
  const insights = []
  const categoryIds = new Set([
    ...Object.keys(currentByCategory),
    ...Object.keys(previousMonthsAvgByCategory)
  ])

  for (const categoryId of categoryIds) {
    const currentCents = Math.max(toCents(currentByCategory[categoryId]), 0)
    const avgCents = Math.max(toCents(previousMonthsAvgByCategory[categoryId]), 0)
    if (avgCents <= 0) continue

    const diffCents = currentCents - avgCents
    const diffPercent = Math.round((diffCents / avgCents) * 1000) / 10
    if (Math.abs(diffPercent) < minDiffPercent) continue

    insights.push({
      categoryId,
      categoryName: categoryNames[categoryId] || 'Categoria',
      currentAmount: fromCents(currentCents),
      averageAmount: fromCents(avgCents),
      diffAmount: fromCents(Math.abs(diffCents)),
      diffPercent,
      trend: diffCents < 0 ? 'saving' : 'increase'
    })
  }

  return insights.sort((a, b) => Math.abs(b.diffAmount) - Math.abs(a.diffAmount))
}

/**
 * Calcula quanto o usuario pode gastar por dia ate o fim do mes sem ficar no vermelho.
 */
export function calculateSafeDailySpend({
  availableBalance = 0,
  upcomingBills = 0,
  daysRemaining = 1
}) {
  const days = Math.max(Number(daysRemaining) || 1, 1)
  const freeCents = toCents(availableBalance) - Math.max(toCents(upcomingBills), 0)
  const dailyCents = freeCents > 0 ? Math.floor(freeCents / days) : 0

  return {
    availableBalance: fromCents(toCents(availableBalance)),
    upcomingBills: fromCents(Math.max(toCents(upcomingBills), 0)),
    freeTotal: fromCents(freeCents),
    daysRemaining: days,
    safeDailySpend: fromCents(dailyCents),
    isDeficit: freeCents < 0
  }
}
