/**
 * Calculadora de rebalanceamento de carteira ("Onde aportar este mes").
 * Distribui um novo aporte apenas nas classes abaixo da meta, sem sugerir vendas.
 */

const toCents = (value) => Math.round((Number(value) || 0) * 100)
const fromCents = (cents) => Math.round(cents) / 100

/**
 * @param {object} params
 * @param {Array<{assetClass: string, currentValue: number}>} params.positions
 * @param {Array<{assetClass: string, targetPercent: number}>} params.targets
 * @param {number} params.contributionAmount - Valor disponivel para aportar em reais.
 */
export function calculatePortfolioRebalance({ positions = [], targets = [], contributionAmount = 0 }) {
  const contributionCents = Math.max(toCents(contributionAmount), 0)
  const currentByClass = new Map()
  for (const pos of positions) {
    const key = String(pos.assetClass || '').trim()
    if (!key) continue
    currentByClass.set(key, (currentByClass.get(key) || 0) + Math.max(toCents(pos.currentValue), 0))
  }

  const targetByClass = new Map()
  for (const target of targets) {
    const key = String(target.assetClass || '').trim()
    if (!key) continue
    targetByClass.set(key, Math.max(Number(target.targetPercent) || 0, 0))
  }

  const classes = [...new Set([...currentByClass.keys(), ...targetByClass.keys()])]
  const currentTotalCents = [...currentByClass.values()].reduce((sum, v) => sum + v, 0)
  const projectedTotalCents = currentTotalCents + contributionCents
  const targetPercentSum = [...targetByClass.values()].reduce((sum, v) => sum + v, 0)

  const items = classes.map((assetClass) => {
    const currentCents = currentByClass.get(assetClass) || 0
    const rawTargetPercent = targetByClass.get(assetClass) || 0
    const normalizedTargetPercent = targetPercentSum > 0
      ? (rawTargetPercent / targetPercentSum) * 100
      : 0
    const targetCentsAfter = Math.round((projectedTotalCents * normalizedTargetPercent) / 100)
    const deficitCents = Math.max(targetCentsAfter - currentCents, 0)
    return {
      assetClass,
      currentCents,
      rawTargetPercent,
      normalizedTargetPercent,
      deficitCents
    }
  })

  const totalDeficitCents = items.reduce((sum, item) => sum + item.deficitCents, 0)
  const lastDeficitIdx = items.reduce((last, item, idx) => (item.deficitCents > 0 ? idx : last), -1)
  let remainingCents = contributionCents

  const suggestions = items.map((item, idx) => {
    let suggestedCents = 0
    if (contributionCents > 0 && totalDeficitCents > 0 && item.deficitCents > 0) {
      if (idx === lastDeficitIdx) {
        suggestedCents = Math.min(remainingCents, contributionCents)
      } else {
        suggestedCents = Math.min(
          remainingCents,
          Math.round((contributionCents * item.deficitCents) / totalDeficitCents)
        )
      }
      remainingCents -= suggestedCents
    }
    const projectedCents = item.currentCents + suggestedCents
    const currentPercent = currentTotalCents > 0
      ? Math.round((item.currentCents / currentTotalCents) * 10000) / 100
      : 0
    const projectedPercent = projectedTotalCents > 0
      ? Math.round((projectedCents / projectedTotalCents) * 10000) / 100
      : 0

    return {
      assetClass: item.assetClass,
      currentValue: fromCents(item.currentCents),
      currentPercent,
      targetPercent: Math.round(item.normalizedTargetPercent * 100) / 100,
      suggestedAmount: fromCents(suggestedCents),
      projectedValue: fromCents(projectedCents),
      projectedPercent
    }
  })

  return {
    currentTotal: fromCents(currentTotalCents),
    contributionAmount: fromCents(contributionCents),
    projectedTotal: fromCents(projectedTotalCents),
    targetPercentSum: Math.round(targetPercentSum * 100) / 100,
    suggestions: suggestions.sort((a, b) => b.suggestedAmount - a.suggestedAmount)
  }
}
