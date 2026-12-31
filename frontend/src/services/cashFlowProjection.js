/**
 * Projecao de fluxo de caixa para 30/60/90 dias.
 * Combina saldo atual, faturas abertas, contas recorrentes futuras e receitas previstas.
 */

const toCents = (value) => Math.round((Number(value) || 0) * 100)
const fromCents = (cents) => Math.round(cents) / 100

function toIsoDate(date) {
  return date.toISOString().slice(0, 10)
}

function addDays(baseDate, days) {
  const d = new Date(baseDate.getTime())
  d.setUTCDate(d.getUTCDate() + days)
  return d
}

/**
 * @param {object} params
 * @param {number} params.currentBalance - Saldo atual em reais.
 * @param {string} [params.startDate] - Data inicial YYYY-MM-DD (default: hoje UTC).
 * @param {number} [params.horizonDays=90] - Horizonte de projecao em dias.
 * @param {Array<{date: string, amount: number, type: 'income'|'expense', label?: string}>} [params.events]
 */
export function buildCashFlowProjection({
  currentBalance = 0,
  startDate = new Date().toISOString().slice(0, 10),
  horizonDays = 90,
  events = []
}) {
  const start = new Date(`${startDate}T00:00:00.000Z`)
  const days = Math.max(Number(horizonDays) || 90, 1)
  const eventsByDate = new Map()

  for (const event of events) {
    if (!event?.date) continue
    const list = eventsByDate.get(event.date) || []
    list.push(event)
    eventsByDate.set(event.date, list)
  }

  let balanceCents = toCents(currentBalance)
  let lowestBalanceCents = balanceCents
  let lowestBalanceDate = startDate
  let firstNegativeDate = null
  const timeline = []

  for (let i = 0; i <= days; i += 1) {
    const dateKey = toIsoDate(addDays(start, i))
    const dayEvents = eventsByDate.get(dateKey) || []
    let inflowCents = 0
    let outflowCents = 0

    for (const event of dayEvents) {
      const amountCents = Math.abs(toCents(event.amount))
      if (event.type === 'income') {
        inflowCents += amountCents
      } else {
        outflowCents += amountCents
      }
    }

    balanceCents += inflowCents - outflowCents
    if (balanceCents < lowestBalanceCents) {
      lowestBalanceCents = balanceCents
      lowestBalanceDate = dateKey
    }
    if (firstNegativeDate === null && balanceCents < 0) {
      firstNegativeDate = dateKey
    }

    timeline.push({
      date: dateKey,
      inflow: fromCents(inflowCents),
      outflow: fromCents(outflowCents),
      balance: fromCents(balanceCents)
    })
  }

  const pickCheckpoint = (day) => timeline[Math.min(day, timeline.length - 1)]?.balance ?? fromCents(balanceCents)

  return {
    startDate,
    horizonDays: days,
    startingBalance: fromCents(toCents(currentBalance)),
    checkpoints: {
      day30: pickCheckpoint(30),
      day60: pickCheckpoint(60),
      day90: pickCheckpoint(90)
    },
    lowestBalance: fromCents(lowestBalanceCents),
    lowestBalanceDate,
    firstNegativeDate,
    willGoNegative: firstNegativeDate !== null,
    timeline
  }
}
