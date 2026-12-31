/**
 * Cofres / "Caixinhas" dentro das metas:
 * vincula investimentos a uma meta para atualizar o progresso automaticamente.
 */

const toCents = (value) => Math.round(Math.max(Number(value) || 0, 0) * 100)
const fromCents = (cents) => Math.round(cents) / 100

/**
 * Calcula o progresso consolidado de uma meta considerando saldo manual + investimentos vinculados.
 */
export function calculateGoalVaultProgress({
  goal,
  linkedInvestments = []
}) {
  const targetCents = toCents(goal?.targetAmount)
  const manualCents = toCents(goal?.currentAmount)
  const investedCurrentCents = linkedInvestments.reduce((sum, inv) => (
    sum + toCents(inv.currentValue ?? inv.amount)
  ), 0)
  const investedPrincipalCents = linkedInvestments.reduce((sum, inv) => (
    sum + toCents(inv.investedAmount ?? inv.amount)
  ), 0)

  const totalCurrentCents = manualCents + investedCurrentCents
  const totalYieldCents = investedCurrentCents - investedPrincipalCents
  const progressPercent = targetCents > 0
    ? Math.min(Math.round((totalCurrentCents / targetCents) * 1000) / 10, 100)
    : 0
  const remainingCents = Math.max(targetCents - totalCurrentCents, 0)

  return {
    goalId: goal?.id || null,
    targetAmount: fromCents(targetCents),
    manualAmount: fromCents(manualCents),
    linkedInvestmentsAmount: fromCents(investedCurrentCents),
    linkedInvestmentsYield: fromCents(totalYieldCents),
    totalCurrentAmount: fromCents(totalCurrentCents),
    remainingAmount: fromCents(remainingCents),
    progressPercent,
    isCompleted: targetCents > 0 && totalCurrentCents >= targetCents
  }
}
