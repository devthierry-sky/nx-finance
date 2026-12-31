/**
 * Previsao de estouro de orcamento com base no ritmo diario de gastos.
 * Todos os calculos internos usam centavos inteiros para evitar erro de ponto flutuante.
 */

const toCents = (value) => Math.round((Number(value) || 0) * 100)
const fromCents = (cents) => Math.round(cents) / 100

/**
 * Retorna a quantidade de dias em um mes YYYY-MM.
 */
export function getDaysInMonth(monthYear) {
  const match = /^(\d{4})-(\d{2})$/.exec(String(monthYear || ''))
  if (!match) return 30
  const year = Number(match[1])
  const month = Number(match[2])
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

/**
 * Calcula a previsao de gasto ate o fim do mes para um orcamento.
 * @param {object} params
 * @param {string} params.monthYear - Mes no formato YYYY-MM.
 * @param {number} params.limit - Limite em reais.
 * @param {number} params.spent - Gasto acumulado ate o momento em reais.
 * @param {number} [params.currentDay] - Dia atual do mes (1..daysInMonth).
 */
export function calculateBudgetForecast({ monthYear, limit, spent, currentDay }) {
  const daysInMonth = getDaysInMonth(monthYear)
  const day = Math.min(Math.max(Number(currentDay) || 1, 1), daysInMonth)
  const limitCents = Math.max(toCents(limit), 0)
  const spentCents = Math.max(toCents(spent), 0)

  const dailyRateCents = spentCents / day
  const projectedSpentCents = Math.round(dailyRateCents * daysInMonth)
  const percentUsed = limitCents > 0 ? Math.round((spentCents / limitCents) * 1000) / 10 : 0
  const projectedPercent = limitCents > 0 ? Math.round((projectedSpentCents / limitCents) * 1000) / 10 : 0

  let estimatedExhaustDay = null
  if (limitCents > 0 && dailyRateCents > 0) {
    if (spentCents >= limitCents) {
      estimatedExhaustDay = day
    } else {
      const exhaustDay = Math.ceil(limitCents / dailyRateCents)
      if (exhaustDay <= daysInMonth) {
        estimatedExhaustDay = exhaustDay
      }
    }
  }

  let riskLevel = 'safe'
  if (limitCents > 0 && spentCents >= limitCents) {
    riskLevel = 'exceeded'
  } else if (projectedPercent >= 100) {
    riskLevel = 'critical'
  } else if (projectedPercent >= 80 || percentUsed >= 80) {
    riskLevel = 'warning'
  }

  return {
    daysInMonth,
    currentDay: day,
    limit: fromCents(limitCents),
    spent: fromCents(spentCents),
    dailyAverage: fromCents(Math.round(dailyRateCents)),
    projectedSpent: fromCents(projectedSpentCents),
    projectedRemaining: fromCents(limitCents - projectedSpentCents),
    percentUsed,
    projectedPercent,
    estimatedExhaustDay,
    riskLevel
  }
}

/**
 * Gera previsao para uma lista de orcamentos e ordena pelos mais criticos.
 */
export function buildBudgetForecasts(budgets = [], spentByCategory = {}, monthYear, currentDay) {
  const rank = { exceeded: 0, critical: 1, warning: 2, safe: 3 }
  return budgets
    .map((budget) => {
      const spent = Number(spentByCategory[budget.categoryId] || 0)
      return {
        budgetId: budget.id,
        categoryId: budget.categoryId,
        ...calculateBudgetForecast({
          monthYear,
          limit: budget.limit,
          spent,
          currentDay
        })
      }
    })
    .sort((a, b) => (rank[a.riskLevel] - rank[b.riskLevel]) || (b.projectedPercent - a.projectedPercent))
}
