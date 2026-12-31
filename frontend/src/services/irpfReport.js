/**
 * Consolidador anual para apoio a declaracao de Imposto de Renda (IRPF).
 */

const toCents = (value) => Math.round((Number(value) || 0) * 100)
const fromCents = (cents) => Math.round(cents) / 100

/**
 * @param {object} params
 * @param {number} params.taxYear
 * @param {Array<{name: string, ticker?: string, type: string, quantity?: number, amount: number}>} [params.positions]
 * @param {Array<{type: string, paymentDate: string, netAmount: number, taxes?: number}>} [params.incomes]
 */
export function buildIrpfAnnualReport({
  taxYear,
  positions = [],
  incomes = []
}) {
  const yearPrefix = String(taxYear)
  const yearIncomes = incomes.filter((inc) => String(inc.paymentDate || '').startsWith(yearPrefix))

  let dividendsCents = 0
  let jcpCents = 0
  let fiiYieldsCents = 0
  let otherIncomeCents = 0
  let totalTaxesCents = 0

  for (const inc of yearIncomes) {
    const netCents = Math.max(toCents(inc.netAmount), 0)
    totalTaxesCents += Math.max(toCents(inc.taxes), 0)
    if (inc.type === 'dividend') dividendsCents += netCents
    else if (inc.type === 'jcp') jcpCents += netCents
    else if (inc.type === 'fii_yield') fiiYieldsCents += netCents
    else otherIncomeCents += netCents
  }

  const assets = positions.map((pos) => ({
    name: pos.name,
    ticker: pos.ticker || null,
    type: pos.type,
    quantity: Number(pos.quantity) || 0,
    costBasis: fromCents(Math.max(toCents(pos.amount), 0))
  }))

  const totalCostBasisCents = assets.reduce((sum, a) => sum + toCents(a.costBasis), 0)

  return {
    taxYear: Number(taxYear),
    assets,
    totalCostBasis: fromCents(totalCostBasisCents),
    incomeSummary: {
      dividendsExempt: fromCents(dividendsCents),
      fiiYieldsExempt: fromCents(fiiYieldsCents),
      jcpExclusiveTax: fromCents(jcpCents),
      otherIncome: fromCents(otherIncomeCents),
      totalNetIncome: fromCents(dividendsCents + fiiYieldsCents + jcpCents + otherIncomeCents),
      totalTaxesWithheld: fromCents(totalTaxesCents)
    }
  }
}
