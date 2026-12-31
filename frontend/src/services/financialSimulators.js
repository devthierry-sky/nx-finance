/**
 * Simuladores financeiros rapidos:
 * - Juros compostos e independencia financeira
 * - Reserva de emergencia
 * - Quitacao antecipada de dividas/parcelas
 */

const roundMoney = (value) => Math.round((Number(value) || 0) * 100) / 100

/**
 * Simula juros compostos com aporte mensal fixo.
 */
export function simulateCompoundInterest({
  initialAmount = 0,
  monthlyContribution = 0,
  annualRatePercent = 10,
  years = 10
}) {
  const months = Math.max(Math.round((Number(years) || 0) * 12), 0)
  const monthlyRate = Math.pow(1 + (Number(annualRatePercent) || 0) / 100, 1 / 12) - 1
  let balance = Math.max(Number(initialAmount) || 0, 0)
  let totalContributed = balance
  const yearly = []

  for (let m = 1; m <= months; m += 1) {
    balance = balance * (1 + monthlyRate) + Math.max(Number(monthlyContribution) || 0, 0)
    totalContributed += Math.max(Number(monthlyContribution) || 0, 0)
    if (m % 12 === 0 || m === months) {
      yearly.push({
        year: Math.ceil(m / 12),
        totalContributed: roundMoney(totalContributed),
        interestEarned: roundMoney(balance - totalContributed),
        balance: roundMoney(balance)
      })
    }
  }

  return {
    finalBalance: roundMoney(balance),
    totalContributed: roundMoney(totalContributed),
    totalInterest: roundMoney(balance - totalContributed),
    monthlyPassiveIncomeEstimate: roundMoney(balance * monthlyRate),
    yearly
  }
}

/**
 * Calcula quantos meses de gasto a reserva atual cobre e o valor alvo ideal.
 */
export function simulateEmergencyFund({
  currentReserve = 0,
  monthlyExpenses = 0,
  targetMonths = 6
}) {
  const reserve = Math.max(Number(currentReserve) || 0, 0)
  const expenses = Math.max(Number(monthlyExpenses) || 0, 0)
  const monthsGoal = Math.max(Number(targetMonths) || 6, 1)
  const targetAmount = expenses * monthsGoal
  const coveredMonths = expenses > 0 ? Math.round((reserve / expenses) * 10) / 10 : null
  const missingAmount = Math.max(targetAmount - reserve, 0)
  const progressPercent = targetAmount > 0 ? Math.min(Math.round((reserve / targetAmount) * 1000) / 10, 100) : 0

  return {
    currentReserve: roundMoney(reserve),
    monthlyExpenses: roundMoney(expenses),
    targetMonths: monthsGoal,
    targetAmount: roundMoney(targetAmount),
    coveredMonths,
    missingAmount: roundMoney(missingAmount),
    progressPercent
  }
}

/**
 * Compara o custo/prazo de uma divida com e sem amortizacao extra mensal.
 */
export function simulateEarlyDebtPayoff({
  principal = 0,
  monthlyRatePercent = 1.5,
  monthlyPayment = 0,
  extraPayment = 0,
  maxMonths = 360
}) {
  const run = (payment) => {
    let balance = Math.max(Number(principal) || 0, 0)
    const rate = Math.max(Number(monthlyRatePercent) || 0, 0) / 100
    let months = 0
    let totalInterest = 0
    while (balance > 0.01 && months < maxMonths) {
      const interest = balance * rate
      if (payment <= interest && rate > 0) {
        return { months: Infinity, totalInterest: Infinity, paidOff: false }
      }
      const principalPaid = Math.min(balance, payment - interest)
      balance -= principalPaid
      totalInterest += interest
      months += 1
    }
    return {
      months,
      totalInterest: roundMoney(totalInterest),
      paidOff: balance <= 0.01
    }
  }

  const base = run(Math.max(Number(monthlyPayment) || 0, 0))
  const accelerated = run(Math.max(Number(monthlyPayment) || 0, 0) + Math.max(Number(extraPayment) || 0, 0))

  return {
    base,
    accelerated,
    monthsSaved: Number.isFinite(base.months) && Number.isFinite(accelerated.months)
      ? Math.max(base.months - accelerated.months, 0)
      : null,
    interestSaved: Number.isFinite(base.totalInterest) && Number.isFinite(accelerated.totalInterest)
      ? roundMoney(Math.max(base.totalInterest - accelerated.totalInterest, 0))
      : null
  }
}
