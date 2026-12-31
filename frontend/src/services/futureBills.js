import { roundMoney } from './calculations.js'
import { shiftMonth } from './dashboardSummary.js'
import { generateBillOccurrences } from './recurringOccurrences.js'
import { getInvoicePeriodFor, getInvoicePeriodShortLabel } from './creditCardInvoices.js'

const MONTH_SHORT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']

function shortMonthOf(dateString) {
  const month = Number(String(dateString || '').slice(5, 7))
  return MONTH_SHORT[month - 1] || ''
}

function parseInstallment(description) {
  const match = /^(.*)\s\((\d+)\/(\d+)\)$/.exec(String(description || '').trim())
  if (!match) return null
  const total = Number(match[3])
  if (!(total > 1)) return null
  return { base: match[1].trim(), index: Number(match[2]), total }
}

function addMonthsToDateString(dateString, delta) {
  const year = Number(String(dateString).slice(0, 4))
  const month = Number(String(dateString).slice(5, 7))
  const index = year * 12 + (month - 1) + delta
  return `${Math.floor(index / 12)}-${String(index % 12 + 1).padStart(2, '0')}-01`
}

function normalizeDescription(description) {
  return String(description || '').replace(/\s\(\d+\/\d+\)$/, '').trim().toLowerCase()
}

/**
 * Projeta receitas e despesas mensais (agendadas, faturas e contas recorrentes
 * pendentes) para uma janela de `months` meses a partir de `startMonth` (inclusive).
 */
export function getFutureMonthsForecast(
  transactions,
  recurringBills,
  categories,
  startMonth,
  months = 12,
  creditCards = [],
  paidInvoiceKeys = null
) {
  // Fatura marcada como paga não é mais conta futura: suas compras saem da
  // previsão do mês de vencimento (e voltam se a fatura for desmarcada).
  const isInvoicePaid = (creditCardId, periodEnd) =>
    Boolean(paidInvoiceKeys?.has(`${creditCardId}:${periodEnd}`))
  const count = Math.max(1, Math.trunc(Number(months) || 12))
  const txList = Array.isArray(transactions) ? transactions : []
  const bills = Array.isArray(recurringBills) ? recurringBills : []
  const categoryMap = new Map(
    (Array.isArray(categories) ? categories : []).map(cat => [cat.id, cat])
  )
  const cardMap = new Map((Array.isArray(creditCards) ? creditCards : []).map(card => [card.id, card]))
  const cardByName = new Map((Array.isArray(creditCards) ? creditCards : [])
    .map(card => [String(card.name || '').trim().toLocaleLowerCase('pt-BR'), card]))

  // Pagamentos parciais são movimentações de caixa, mas a previsão da fatura
  // deve exibir apenas o saldo que ainda falta pagar no vencimento.
  const partialPaymentsByInvoice = new Map()
  for (const tx of txList) {
    if (tx?.type !== 'expense' || tx.creditCardId || !tx.description) continue
    const match = /^Pagamento parcial fatura (.+) \((\d{4}-\d{2}-\d{2})\)$/i.exec(String(tx.description).trim())
    if (!match) continue
    const card = cardByName.get(match[1].trim().toLocaleLowerCase('pt-BR'))
    if (!card) continue
    const key = `${card.id}|${match[2]}`
    const payment = partialPaymentsByInvoice.get(key) || { amountCents: 0, date: tx.date }
    payment.amountCents += Math.round((Number(tx.amount) || 0) * 100)
    if (String(tx.date || '') > String(payment.date || '')) payment.date = tx.date
    partialPaymentsByInvoice.set(key, payment)
  }

  // Séries de parcelas ("celular (1/3)"…"celular (3/3)"): meses extremos da
  // compra para o selo ao lado do nome ("jan → mar" = comprei em jan, pago até mar).
  const seriesByKey = new Map()
  for (const tx of txList) {
    const parsed = parseInstallment(tx?.description)
    const date = String(tx?.date || '').slice(0, 10)
    if (!parsed || !/^\d{4}-\d{2}-\d{2}$/.test(date)) continue
    const key = `${parsed.base}|${parsed.total}`
    const entry = seriesByKey.get(key) || { min: date, max: date }
    entry.min = date < entry.min ? date : entry.min
    entry.max = date > entry.max ? date : entry.max
    seriesByKey.set(key, entry)
  }

  function purchaseLabelFor(description, dateString) {
    const parsed = parseInstallment(description)
    if (parsed && parsed.index >= 1 && parsed.index <= parsed.total) {
      // Pela própria numeração ("(11/12)" em abril ⇒ 1ª em junho do ano
      // anterior, última em maio): não depende de a janela carregada ter a
      // série inteira (antes saía "nov → mai" porque a compra era de junho).
      const first = addMonthsToDateString(dateString, -(parsed.index - 1))
      const last = addMonthsToDateString(dateString, parsed.total - parsed.index)
      if (first.slice(0, 7) !== last.slice(0, 7)) return `${shortMonthOf(first)} → ${shortMonthOf(last)}`
      return shortMonthOf(first)
    }
    if (parsed) {
      const entry = seriesByKey.get(`${parsed.base}|${parsed.total}`)
      if (entry && entry.min !== entry.max) return `${shortMonthOf(entry.min)} → ${shortMonthOf(entry.max)}`
    }
    return shortMonthOf(dateString)
  }

  // Ocorrências já cobertas por uma movimentação existente não entram de
  // novo na previsão (evita contar a mesma conta duas vezes).
  const coveredOccurrences = new Set(
    txList
      .filter(tx => tx?.recurringBillId && tx?.recurringOccurrenceDate)
      .map(tx => `${tx.recurringBillId}|${String(tx.recurringOccurrenceDate).slice(0, 10)}`)
  )
  const cardTxCoverage = new Set()
  for (const tx of txList) {
    if (tx?.type !== 'expense' || !tx.creditCardId) continue
    const card = cardMap.get(tx.creditCardId)
    const period = card ? getInvoicePeriodFor(String(tx.date || '').slice(0, 10), card) : null
    if (!period) continue
    cardTxCoverage.add(`${card.id}|${period.periodEnd}|${normalizeDescription(tx.description)}|${Math.round(Number(tx.amount) * 100)}`)
  }

  function cardItemFields(card, purchaseDate) {
    const period = getInvoicePeriodFor(purchaseDate, card)
    const periodShort = period ? getInvoicePeriodShortLabel(period) : ''
    return {
      categoryName: `Cartão ${card.name}`,
      categoryColor: card.color || null,
      creditCardId: card.id,
      periodStart: period?.periodStart || null,
      periodEnd: period?.periodEnd || null,
      periodLabel: periodShort || null
    }
  }

  return Array.from({ length: count }, (_, index) => {
    const month = shiftMonth(startMonth, index)
    const [yearStr, monthStr] = month.split('-')
    const lastDay = new Date(Number(yearStr), Number(monthStr), 0).getDate()
    const periodStart = `${month}-01`
    const periodEnd = `${month}-${String(lastDay).padStart(2, '0')}`

    const items = []
    const seenInstallmentKeys = new Set()
    let scheduledCents = 0
    let recurringCents = 0
    const cardInvoiceCents = new Map()

    let incomeCents = 0
    for (const tx of txList) {
      const dateStr = String(tx?.date || '')
      if (tx?.type === 'income' && dateStr.startsWith(month)) {
        const cents = Math.round((Number(tx.amount) || 0) * 100)
        incomeCents += cents
        const category = tx.categoryId ? categoryMap.get(tx.categoryId) : null
        items.push({
          id: tx.id,
          date: dateStr,
          description: tx.description || 'Receita',
          categoryId: tx.categoryId || null,
          categoryName: tx.category?.name || category?.name || 'Sem categoria',
          categoryColor: tx.category?.color || category?.color || null,
          amount: roundMoney(cents / 100),
          source: 'income'
        })
      }
      if (tx?.type !== 'expense') continue
      if (!tx.creditCardId && /^Pagamento parcial fatura .+ \(\d{4}-\d{2}-\d{2}\)$/i.test(String(tx.description || '').trim())) continue
      const amount = Number(tx.amount) || 0
      const cents = Math.round(amount * 100)
      if (tx.creditCardId) {
        const card = cardMap.get(tx.creditCardId)
        if (!card) continue
        const dueDate = getCreditCardDueDate(dateStr, card)
        // Parcela (descrição "(n/m)"): exibida no mês da própria parcela —
        // pula o mês da compra e termina no mês final, como na criação em
        // Movimentações. Compra avulsa continua pelo vencimento da fatura.
        const installment = parseInstallment(tx.description)
        const bucketDate = installment ? dateStr.slice(0, 10) : dueDate
        if (!bucketDate.startsWith(month)) continue
        if (isInvoicePaid(card.id, getInvoicePeriodFor(dateStr, card)?.periodEnd)) continue
        if (installment) {
          const installmentKey = `${tx.creditCardId}|${bucketDate}|${tx.description}|${cents}`
          if (seenInstallmentKeys.has(installmentKey)) continue
          seenInstallmentKeys.add(installmentKey)
        }
        scheduledCents += cents
        const invoicePeriodEnd = getInvoicePeriodFor(dateStr, card)?.periodEnd
        if (invoicePeriodEnd) {
          const invoiceKey = `${card.id}|${invoicePeriodEnd}`
          cardInvoiceCents.set(invoiceKey, (cardInvoiceCents.get(invoiceKey) || 0) + cents)
        }
        items.push({
          id: tx.id,
          transactionId: tx.id,
          date: bucketDate,
          description: tx.description || 'Compra no cartão',
          categoryId: tx.categoryId || null,
          amount: roundMoney(cents / 100),
          source: 'credit-card',
          purchaseLabel: purchaseLabelFor(tx.description, dateStr) || null,
          ...cardItemFields(card, dateStr)
        })
        continue
      }
      if (!dateStr.startsWith(month)) continue
      if (parseInstallment(tx.description)) {
        const installmentKey = `${dateStr}|${tx.description}|${cents}`
        if (seenInstallmentKeys.has(installmentKey)) continue
        seenInstallmentKeys.add(installmentKey)
      }
      scheduledCents += cents

      const category = tx.categoryId ? categoryMap.get(tx.categoryId) : null
      items.push({
        id: tx.id,
        date: dateStr,
        description: tx.description || 'Despesa',
        categoryId: tx.categoryId || null,
        categoryName: tx.category?.name || category?.name || 'Sem categoria',
        categoryColor: tx.category?.color || category?.color || null,
        amount: roundMoney(cents / 100),
        source: tx.recurringBillId ? 'recurring' : 'scheduled'
      })
    }

    for (const bill of bills) {
      // No cartão, a ocorrência pode ter sido gerada meses antes do
      // vencimento da fatura: amplia a janela e filtra pelo mês da fatura.
      const occurrences = bill.creditCardId
        ? generateBillOccurrences(bill, `${shiftMonth(month, -3)}-01`, periodEnd, txList)
        : generateBillOccurrences(bill, periodStart, periodEnd, txList)
      for (const occ of occurrences) {
        if (occ.status === 'paid') continue
        if (coveredOccurrences.has(`${occ.billId}|${occ.dueDate}`)) continue
        const amount = Number(occ.amount) || 0
        const cents = Math.round(amount * 100)

        // Recorrente no cartão: entra na fatura do cartão (pela data de
        // vencimento da fatura), não como conta pendente de pagar.
        if (occ.creditCardId) {
          const card = cardMap.get(occ.creditCardId)
          const dueDate = card ? getCreditCardDueDate(occ.dueDate, card) : ''
          if (card && dueDate.startsWith(month)) {
            const occPeriod = getInvoicePeriodFor(occ.dueDate, card)
            if (isInvoicePaid(card.id, occPeriod?.periodEnd)) continue
            if (cardTxCoverage.has(`${card.id}|${occPeriod?.periodEnd}|${normalizeDescription(occ.description)}|${cents}`)) continue
            scheduledCents += cents
            if (occPeriod?.periodEnd) {
              const invoiceKey = `${card.id}|${occPeriod.periodEnd}`
              cardInvoiceCents.set(invoiceKey, (cardInvoiceCents.get(invoiceKey) || 0) + cents)
            }
            items.push({
              id: occ.id,
              date: dueDate,
              description: occ.description || 'Conta recorrente',
              categoryId: occ.categoryId || null,
              amount: roundMoney(cents / 100),
              source: 'credit-card',
              purchaseLabel: shortMonthOf(occ.dueDate) || null,
              ...cardItemFields(card, occ.dueDate)
            })
            continue
          }
          if (card) continue
        }

        recurringCents += cents

        const category = occ.categoryId ? categoryMap.get(occ.categoryId) : null
        items.push({
          id: occ.id,
          date: occ.dueDate,
          description: occ.description || 'Conta recorrente',
          categoryId: occ.categoryId || null,
          categoryName: occ.category?.name || category?.name || 'Sem categoria',
          categoryColor: occ.category?.color || category?.color || null,
          amount: roundMoney(cents / 100),
          source: 'recurring'
        })
      }
    }

    for (const [key, payment] of partialPaymentsByInvoice) {
      const [cardId, invoicePeriodEnd] = key.split('|')
      const card = cardMap.get(cardId)
      if (!card || isInvoicePaid(cardId, invoicePeriodEnd)) continue
      const dueDate = getCreditCardDueDate(invoicePeriodEnd, card)
      if (!dueDate.startsWith(month) || payment.amountCents <= 0) continue
      const availableInvoiceCents = cardInvoiceCents.get(key) || 0
      const adjustmentCents = Math.min(payment.amountCents, availableInvoiceCents)
      if (adjustmentCents <= 0) continue
      scheduledCents -= adjustmentCents
      cardInvoiceCents.set(key, availableInvoiceCents - adjustmentCents)
      items.push({
        id: `partial-payment-${key}`,
        date: payment.date || dueDate,
        description: `Pagamento parcial — ${card.name}`,
        categoryName: 'Já pago nesta fatura',
        amount: roundMoney(-adjustmentCents / 100),
        source: 'credit-card',
        creditCardId: cardId,
        periodEnd: invoicePeriodEnd
      })
    }

    items.sort((a, b) => {
      const dateCmp = String(b.date || '').localeCompare(String(a.date || ''))
      if (dateCmp !== 0) return dateCmp
      return String(a.description || '').localeCompare(String(b.description || ''), 'pt-BR')
    })

    const scheduledTotal = roundMoney(scheduledCents / 100)
    const recurringTotal = roundMoney(recurringCents / 100)
    const total = roundMoney((scheduledCents + recurringCents) / 100)
    const incomeTotal = roundMoney(incomeCents / 100)
    const projectedBalance = roundMoney(incomeTotal - total)

    return {
      month,
      total,
      incomeTotal,
      projectedBalance,
      scheduledTotal,
      recurringTotal,
      items
    }
  })
}

export function getCreditCardDueDate(purchaseDate, card) {
  const [year, month, day] = String(purchaseDate).slice(0, 10).split('-').map(Number)
  const closingDay = Number(card?.closingDay)
  const dueDay = Number(card?.dueDay)
  if (!year || !month || !day || !closingDay || !dueDay) return ''
  const closingMonth = day <= closingDay ? `${year}-${String(month).padStart(2, '0')}` : shiftMonth(`${year}-${String(month).padStart(2, '0')}`, 1)
  const dueMonth = dueDay <= closingDay ? shiftMonth(closingMonth, 1) : closingMonth
  const [dueYear, dueMonthNumber] = dueMonth.split('-').map(Number)
  const dueLastDay = new Date(Date.UTC(dueYear, dueMonthNumber, 0)).getUTCDate()
  return `${dueMonth}-${String(Math.min(dueDay, dueLastDay)).padStart(2, '0')}`
}
