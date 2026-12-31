/**
 * Checklist de onboarding com progresso real (4 passos).
 */

export function calculateOnboardingProgress({
  categoriesCount = 0,
  transactionsCount = 0,
  budgetsCount = 0,
  goalsCount = 0
} = {}) {
  const steps = [
    {
      id: 'category',
      label: 'Personalize sua primeira categoria',
      completed: Number(categoriesCount) > 0
    },
    {
      id: 'transaction',
      label: 'Registre sua primeira movimentação',
      completed: Number(transactionsCount) > 0
    },
    {
      id: 'budget',
      label: 'Defina um orçamento mensal',
      completed: Number(budgetsCount) > 0
    },
    {
      id: 'goal',
      label: 'Crie sua primeira meta financeira',
      completed: Number(goalsCount) > 0
    }
  ]

  const completedCount = steps.filter((step) => step.completed).length
  const totalCount = steps.length
  const progressPercent = Math.round((completedCount / totalCount) * 100)

  return {
    steps,
    completedCount,
    totalCount,
    progressPercent,
    isComplete: completedCount === totalCount
  }
}
