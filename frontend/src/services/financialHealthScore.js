/**
 * Score de saude financeira (0 a 100) baseado em 4 pilares de 25 pontos cada:
 * 1. Taxa de poupanca
 * 2. Adesao aos orcamentos
 * 3. Meses de reserva de emergencia
 * 4. Comprometimento de renda com parcelas/faturas
 */

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max)
}

export function calculateFinancialHealthScore({
  savingsRatePercent = 0,
  budgetsWithinLimitRatio = 1,
  emergencyFundMonths = 0,
  debtToIncomePercent = 0
} = {}) {
  // 1. Poupanca: 20%+ = 25 pts
  const savingsScore = Math.round(clamp((Number(savingsRatePercent) || 0) / 20, 0, 1) * 25)

  // 2. Orcamentos: 100% dentro do limite = 25 pts
  const budgetScore = Math.round(clamp(Number(budgetsWithinLimitRatio) || 0, 0, 1) * 25)

  // 3. Reserva de emergencia: 6+ meses = 25 pts
  const emergencyScore = Math.round(clamp((Number(emergencyFundMonths) || 0) / 6, 0, 1) * 25)

  // 4. Comprometimento: <= 10% = 25 pts, >= 50% = 0 pts
  const dti = Number(debtToIncomePercent) || 0
  const debtScore = Math.round(clamp((50 - dti) / 40, 0, 1) * 25)

  const totalScore = savingsScore + budgetScore + emergencyScore + debtScore
  let status = 'critical'
  if (totalScore >= 80) status = 'excellent'
  else if (totalScore >= 60) status = 'good'
  else if (totalScore >= 40) status = 'attention'

  return {
    totalScore,
    status,
    pillars: {
      savingsScore,
      budgetScore,
      emergencyScore,
      debtScore
    }
  }
}
