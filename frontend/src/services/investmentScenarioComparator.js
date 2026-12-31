/**
 * Comparador de cenarios de investimento:
 * Poupanca vs. 100% CDI vs. Carteira atual em 1, 5 e 10 anos.
 */

const roundMoney = (value) => Math.round((Number(value) || 0) * 100) / 100

function projectValue({ initialAmount, monthlyContribution, annualRatePercent, years }) {
  const months = Math.max(Math.round(years * 12), 0)
  const monthlyRate = Math.pow(1 + (Number(annualRatePercent) || 0) / 100, 1 / 12) - 1
  let balance = Math.max(Number(initialAmount) || 0, 0)
  for (let m = 0; m < months; m += 1) {
    balance = balance * (1 + monthlyRate) + Math.max(Number(monthlyContribution) || 0, 0)
  }
  return roundMoney(balance)
}

export function compareInvestmentScenarios({
  initialAmount = 0,
  monthlyContribution = 0,
  savingsAnnualRate = 6.17,
  cdiAnnualRate = 10.65,
  portfolioAnnualRate = 12.5,
  horizons = [1, 5, 10]
}) {
  return horizons.map((years) => {
    const savings = projectValue({ initialAmount, monthlyContribution, annualRatePercent: savingsAnnualRate, years })
    const cdi = projectValue({ initialAmount, monthlyContribution, annualRatePercent: cdiAnnualRate, years })
    const portfolio = projectValue({ initialAmount, monthlyContribution, annualRatePercent: portfolioAnnualRate, years })
    return {
      years,
      savings,
      cdi,
      portfolio,
      portfolioAdvantageVsSavings: roundMoney(portfolio - savings),
      cdiAdvantageVsSavings: roundMoney(cdi - savings)
    }
  })
}
