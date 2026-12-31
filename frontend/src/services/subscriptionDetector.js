/**
 * Detector automatico de assinaturas e gastos recorrentes invisiveis.
 * Agrupa despesas com descricao semelhante em meses distintos e alerta aumentos de preco.
 */

const toCents = (value) => Math.round(Math.abs(Number(value) || 0) * 100)
const fromCents = (cents) => Math.round(cents) / 100

function normalizeDescription(desc) {
  return String(desc || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\b(pagamento|parcela|compra|cartao|debito|credito)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * @param {Array<{description: string, amount: number, date: string, type: string}>} transactions
 */
export function detectSubscriptions(transactions = []) {
  const groups = new Map()

  for (const tx of transactions) {
    if (tx?.type !== 'expense' || !tx.date) continue
    const key = normalizeDescription(tx.description)
    if (!key) continue
    const month = String(tx.date).slice(0, 7)
    const cents = toCents(tx.amount)
    if (cents <= 0) continue

    const list = groups.get(key) || []
    list.push({
      label: String(tx.description || '').trim(),
      month,
      date: String(tx.date).slice(0, 10),
      cents
    })
    groups.set(key, list)
  }

  const subscriptions = []
  for (const [key, items] of groups.entries()) {
    const distinctMonths = new Set(items.map((item) => item.month))
    if (distinctMonths.size < 2) continue

    const sorted = [...items].sort((a, b) => a.date.localeCompare(b.date))
    const latest = sorted[sorted.length - 1]
    const previous = sorted[sorted.length - 2]
    const priceIncreased = latest.cents > previous.cents
    const priceIncreaseAmount = priceIncreased ? fromCents(latest.cents - previous.cents) : 0

    subscriptions.push({
      key,
      name: latest.label,
      monthsDetected: distinctMonths.size,
      monthlyAmount: fromCents(latest.cents),
      annualAmount: fromCents(latest.cents * 12),
      lastDate: latest.date,
      priceIncreased,
      priceIncreaseAmount
    })
  }

  subscriptions.sort((a, b) => b.monthlyAmount - a.monthlyAmount)
  const totalMonthlyCents = subscriptions.reduce((sum, s) => sum + toCents(s.monthlyAmount), 0)

  return {
    count: subscriptions.length,
    totalMonthly: fromCents(totalMonthlyCents),
    totalAnnual: fromCents(totalMonthlyCents * 12),
    priceIncreaseCount: subscriptions.filter((s) => s.priceIncreased).length,
    subscriptions
  }
}
