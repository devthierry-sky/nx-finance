export const VARIABLE_OPERATION_TYPES = ['buy', 'sell', 'initial_position']
export const FIXED_INCOME_OPERATION_TYPES = ['contribution', 'redemption', 'initial_position']

export function isFixedIncomeAsset(assetOrClass) {
  const assetClass = typeof assetOrClass === 'string'
    ? assetOrClass
    : assetOrClass?.assetClass
  return assetClass === 'Renda fixa'
}

export function getOperationTypesForAsset(asset) {
  if (!asset) return VARIABLE_OPERATION_TYPES
  return isFixedIncomeAsset(asset)
    ? FIXED_INCOME_OPERATION_TYPES
    : VARIABLE_OPERATION_TYPES
}

export function resolveOperationType(currentType, asset) {
  const allowed = getOperationTypesForAsset(asset)
  return allowed.includes(currentType) ? currentType : allowed[0]
}

export function filterAssets(positions, { assetClass = 'all', search = '' } = {}) {
  const query = String(search || '').trim().toLocaleLowerCase('pt-BR')

  return (positions || []).filter(position => {
    const matchesClass = assetClass === 'all' || position.assetClass === assetClass
    const haystack = `${position.name || ''} ${position.ticker || ''}`.toLocaleLowerCase('pt-BR')
    return matchesClass && (!query || haystack.includes(query))
  })
}

/**
 * Prévia dos valores de um lançamento. Não persiste nada.
 * - compra: total = bruto + custos
 * - venda: total = bruto - custos
 * - renda fixa: valor informado, líquido de custos no resgate
 */
export function computeOperationPreview({
  type,
  quantity,
  unitPrice,
  fees,
  amount
} = {}) {
  const q = Number(quantity) || 0
  const p = Number(unitPrice) || 0
  const f = Number(fees) || 0
  const a = Number(amount) || 0

  if (type === 'buy' || type === 'sell') {
    if (q <= 0 || p <= 0) return { gross: null, total: null }
    const gross = Math.round(q * p * 100) / 100
    return {
      gross,
      total: type === 'buy' ? Math.round((gross + f) * 100) / 100 : Math.round((gross - f) * 100) / 100
    }
  }

  if (type === 'contribution' || type === 'redemption') {
    if (a <= 0) return { gross: null, total: null }
    return {
      gross: a,
      total: type === 'redemption' ? Math.max(0, Math.round((a - f) * 100) / 100) : a
    }
  }

  if (type === 'initial_position') {
    if (q > 0 && p > 0) {
      const gross = Math.round(q * p * 100) / 100
      return { gross, total: gross }
    }
    if (a > 0) return { gross: a, total: a }
  }

  return { gross: null, total: null }
}
