import { apiClient } from './api/apiClient.js'
import { calculations } from './calculations.js'
import { shiftMonth } from './dashboardSummary.js'
import {
  addRecurringPeriod,
  generateOccurrences,
  getBillOccurrences,
  getNextOccurrenceForBill,
  getUpcomingOccurrences,
  normalizeRecurringBill,
  toDateOnlyString
} from './recurringOccurrences.js'

const asList = value => (Array.isArray(value) ? value : [])

const dateOnly = value => {
  if (!value) return null
  const text = String(value)
  return /^\d{4}-\d{2}-\d{2}/.test(text) ? text.slice(0, 10) : text
}

const normalizeTransaction = transaction => {
  if (!transaction) return null
  return {
    ...transaction,
    amount: Number(transaction.amount),
    date: dateOnly(transaction.date),
    recurringOccurrenceDate: transaction.recurringOccurrenceDate
      ? dateOnly(transaction.recurringOccurrenceDate)
      : null
  }
}

const normalizeCategory = category => (category ? { ...category } : null)

const normalizeBudget = budget => (budget ? { ...budget, limit: Number(budget.limit) } : null)

const normalizeGoal = goal => {
  if (!goal) return null
  return {
    ...goal,
    targetAmount: Number(goal.targetAmount),
    currentAmount: Number(goal.currentAmount),
    deadline: dateOnly(goal.deadline)
  }
}

const normalizeInvestment = investment => {
  if (!investment) return null
  return {
    ...investment,
    amount: Number(investment.amount),
    date: dateOnly(investment.date),
    cdiPercent: investment.cdiPercent === null || investment.cdiPercent === undefined
      ? null
      : Number(investment.cdiPercent),
    quantity: investment.quantity === null || investment.quantity === undefined
      ? null
      : Number(investment.quantity),
    currentPrice: investment.currentPrice === null || investment.currentPrice === undefined
      ? null
      : Number(investment.currentPrice)
  }
}

const normalizeBill = bill => {
  if (!bill) return null
  const normalized = normalizeRecurringBill({
    ...bill,
    amount: Number(bill.amount),
    startDate: dateOnly(bill.startDate),
    endDate: bill.endDate ? dateOnly(bill.endDate) : null
  })
  return {
    ...normalized,
    startDate: dateOnly(normalized.startDate),
    endDate: normalized.endDate ? dateOnly(normalized.endDate) : null
  }
}

const toOptionalNumber = value => {
  if (value === null || value === undefined || value === '') return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

const investmentPayload = investment => {
  // Parcial por natureza: só envia as chaves presentes (update não sobrescreve).
  const payload = {}

  if (investment.name !== undefined) payload.name = investment.name
  if (investment.type !== undefined) payload.type = investment.type
  if (investment.institution !== undefined) payload.institution = investment.institution || ''
  if (investment.notes !== undefined) payload.notes = investment.notes || null
  if (investment.ticker !== undefined) payload.ticker = investment.ticker || null
  if (investment.cdiPercent !== undefined) payload.cdiPercent = toOptionalNumber(investment.cdiPercent)
  if (investment.quantity !== undefined) payload.quantity = toOptionalNumber(investment.quantity)
  if (investment.currentPrice !== undefined) payload.currentPrice = toOptionalNumber(investment.currentPrice)
  if (investment.fixedIncomeType !== undefined) payload.fixedIncomeType = investment.fixedIncomeType || null
  if (investment.indexer !== undefined) payload.indexer = investment.indexer || null
  if (investment.rate !== undefined) payload.rate = toOptionalNumber(investment.rate)
  if (investment.remuneration !== undefined) payload.remuneration = investment.remuneration || null
  if (investment.liquidity !== undefined) payload.liquidity = investment.liquidity || null
  if (investment.maturityDate !== undefined) {
    payload.maturityDate = investment.maturityDate ? dateOnly(investment.maturityDate) : null
  }

  // amount/date são campos legados opcionais: não envie null (o backend rejeita).
  if (investment.amount !== undefined && investment.amount !== null && investment.amount !== '') {
    payload.amount = Number(investment.amount)
  }
  if (investment.date) payload.date = dateOnly(investment.date)

  return payload
}

const transactionPayload = transaction => ({
  description: transaction.description,
  amount: Number(transaction.amount),
  type: transaction.type,
  date: dateOnly(transaction.date),
  categoryId: transaction.categoryId || null,
  notes: transaction.notes ?? null,
  recurringBillId: transaction.recurringBillId ?? null,
  recurringOccurrenceDate: transaction.recurringOccurrenceDate
    ? dateOnly(transaction.recurringOccurrenceDate)
    : null,
  investmentId: transaction.investmentId ?? null,
  creditCardId: transaction.creditCardId ?? null,
  endDate: transaction.endDate ? dateOnly(transaction.endDate) : null
})

const billPayload = bill => ({
  description: bill.description,
  amount: Number(bill.amount),
  amountMode: bill.amountMode === 'variable' ? 'variable' : 'fixed',
  categoryId: bill.categoryId || null,
  creditCardId: bill.creditCardId || null,
  dueDay: Number(bill.dueDay),
  frequency: bill.frequency,
  startDate: dateOnly(bill.startDate),
  endDate: bill.endDate ? dateOnly(bill.endDate) : null,
  ...(bill.legacyStatusMigrated === true ? { legacyStatusMigrated: true } : {}),
  ...(bill.autoCreate !== undefined ? { autoCreate: bill.autoCreate === true } : {})
})

async function loadBillsWithTransactions(options = {}) {
  const bills = await apiClient.get('/recurring-bills', options)

  return {
    bills: asList(bills).map(normalizeBill),
    transactions: []
  }
}

async function loadAllTransactionPages(filters = {}, options = {}) {
  const items = []
  let page = 1
  let totalPages = 1
  do {
    if (options.signal?.aborted) throw options.signal.reason || new DOMException('Aborted', 'AbortError')
    const result = await dataService.transactions.getPage({ ...filters, page, pageSize: 100 }, options)
    items.push(...result.items)
    totalPages = Math.max(1, result.totalPages || 1)
    page += 1
  } while (page <= totalPages)
  return items
}

function monthOf(value) {
  return toDateOnlyString(value)?.slice(0, 7)
}

export const dataService = {
  health: () => apiClient.get('/health'),

  creditCards: {
    getAll: async options => asList(await apiClient.get('/credit-cards', options)),
    getInvoicePayments: async (fromMonth, toMonth, options) =>
      asList(await apiClient.get(
        `/credit-cards/invoice-payments?from=${encodeURIComponent(fromMonth)}&to=${encodeURIComponent(toMonth)}`,
        options
      )),
    create: card => apiClient.post('/credit-cards', card),
    update: (id, card) => apiClient.put(`/credit-cards/${id}`, card),
    delete: id => apiClient.delete(`/credit-cards/${id}`)
  },

  transactions: {
    getAll: async (options) =>
      asList(await apiClient.get('/transactions', options)).map(normalizeTransaction),
    getPage: async (filters = {}, options = {}) => {
      const params = new URLSearchParams({ page: String(filters.page || 1), pageSize: String(filters.pageSize || 50) })
      for (const key of ['month', 'type', 'categoryId', 'creditCardId', 'search']) {
        if (filters[key]) params.set(key, filters[key])
      }
      for (const key of ['fromMonth', 'toMonth']) {
        if (filters[key]) params.set(key, filters[key])
      }
      const result = await apiClient.get(`/transactions?${params}`, options)
      return { ...result, items: asList(result?.items).map(normalizeTransaction) }
    },
    getRange: async (fromMonth, toMonth, options = {}) => {
      return loadAllTransactionPages({ fromMonth, toMonth }, options)
    },
    getCategoryStats: async options => {
      const result = await apiClient.get('/transactions/category-stats', options)
      return result && typeof result === 'object' ? result : {}
    },
    getById: async (id, options) =>
      normalizeTransaction(await apiClient.get(`/transactions/${id}`, options)),
    getByMonthYear: async (monthYear, options) => {
      return loadAllTransactionPages({ month: monthYear }, options)
    },
    getByType: async (type, options) => {
      return loadAllTransactionPages({ type: type === 'all' ? undefined : type }, options)
    },
    getByCategory: async (categoryId, options) => {
      return loadAllTransactionPages({ categoryId }, options)
    },
    create: async transaction =>
      normalizeTransaction(
        await apiClient.post('/transactions', transactionPayload(transaction))
      ),
    createInstallments: async transactions =>
      asList(await apiClient.post('/transactions/installments', {
        transactions: transactions.map(transactionPayload)
      })).map(normalizeTransaction),
    update: async (id, updates) => {
      const current = await apiClient.get(`/transactions/${id}`)
      const merged = { ...current, ...updates }
      return normalizeTransaction(
        await apiClient.put(`/transactions/${id}`, transactionPayload(merged))
      )
    },
    delete: id => apiClient.delete(`/transactions/${id}`)
  },

  categories: {
    getAll: async (options) =>
      asList(await apiClient.get('/categories', options)).map(normalizeCategory),
    getById: async (id, options) =>
      normalizeCategory(await apiClient.get(`/categories/${id}`, options)),
    getByType: async (type, options) => {
      const categories = await dataService.categories.getAll(options)
      return categories.filter(c => c.type === type)
    },
    create: input =>
      apiClient.post('/categories', {
        name: input.name,
        type: input.type,
        icon: input.icon || 'CreditCard',
        color: input.color || null
      }),
    update: async (id, input) => {
      const current = await apiClient.get(`/categories/${id}`)
      return apiClient.put(`/categories/${id}`, {
        name: input.name ?? current.name,
        type: input.type ?? current.type,
        icon: input.icon ?? current.icon,
        color: input.color ?? current.color
      })
    },
    delete: id => apiClient.delete(`/categories/${id}`),
    getUsage: async (id, options) => {
      const [transactionCounts, budgets, goals, recurringBills] = await Promise.all([
        dataService.transactions.getCategoryStats(options),
        dataService.budgets.getAll(options),
        dataService.goals.getAll(options),
        dataService.recurringBills.getAll(options)
      ])
      const count = list => list.filter(item => item.categoryId === id).length

      return {
        transactions: transactionCounts[id]?.count || 0,
        budgets: count(budgets),
        goals: count(goals),
        recurringBills: count(recurringBills)
      }
    },
    reassignAndDelete: (sourceId, targetId) =>
      apiClient.post(`/categories/${sourceId}/reassign`, {
        targetId: targetId || null
      })
  },

  budgets: {
    getAll: async (options) =>
      asList(await apiClient.get('/budgets', options)).map(normalizeBudget),
    getByMonthYear: async (monthYear, options) =>
      asList(await apiClient.get(`/budgets/month/${monthYear}`, options)).map(normalizeBudget),
    copyFromMonth: (sourceMonth, targetMonth) => apiClient.post('/budgets/copy-month', { sourceMonth, targetMonth }),
    getById: async (id, options) =>
      normalizeBudget(await apiClient.get(`/budgets/${id}`, options)),
    create: budget =>
      apiClient.post('/budgets', {
        monthYear: budget.monthYear,
        categoryId: budget.categoryId || null,
        limit: Number(budget.limit)
      }),
    update: async (id, updates) => {
      const current = await apiClient.get(`/budgets/${id}`)
      const merged = { ...current, ...updates }
      return apiClient.put(`/budgets/${id}`, {
        monthYear: merged.monthYear,
        categoryId: merged.categoryId || null,
        limit: Number(merged.limit)
      })
    },
    delete: id => apiClient.delete(`/budgets/${id}`)
  },

  goals: {
    getAll: async (options) =>
      asList(await apiClient.get('/goals', options)).map(normalizeGoal),
    getById: async (id, options) =>
      normalizeGoal(await apiClient.get(`/goals/${id}`, options)),
    create: goal =>
      apiClient.post('/goals', {
        name: goal.name,
        targetAmount: Number(goal.targetAmount),
        currentAmount: Number(goal.currentAmount) || 0,
        deadline: dateOnly(goal.deadline),
        categoryId: goal.categoryId || null
      }),
    update: async (id, updates) => {
      const current = await apiClient.get(`/goals/${id}`)
      const merged = { ...current, ...updates }
      return apiClient.put(`/goals/${id}`, {
        name: merged.name,
        targetAmount: Number(merged.targetAmount),
        currentAmount: Number(merged.currentAmount) || 0,
        deadline: dateOnly(merged.deadline),
        categoryId: merged.categoryId || null
      })
    },
    delete: id => apiClient.delete(`/goals/${id}`)
  },

  investments: {
    getAll: async (options) =>
      asList(await apiClient.get('/investments', options)).map(normalizeInvestment),
    getById: async (id, options) =>
      normalizeInvestment(await apiClient.get(`/investments/${id}`, options)),
    getPortfolio: (options) => apiClient.get('/investments/portfolio', options),
    getOverview: (options) => apiClient.get('/investments/overview', options),
    getMonthlyContributions: async (options) => {
      const result = await apiClient.get('/investments/monthly-contributions', options)
      return result?.totals ?? {}
    },
    create: investment => apiClient.post('/investments', investmentPayload(investment)),
    update: (id, updates) => apiClient.put(`/investments/${id}`, investmentPayload(updates)),
    delete: id => apiClient.delete(`/investments/${id}`)
  },

  investmentTransactions: {
    getAll: async (options) => asList(await apiClient.get('/investments/transactions', options)),
    getByInvestment: async (investmentId, options) =>
      asList(await apiClient.get(`/investments/${investmentId}/transactions`, options)),
    create: (investmentId, data) =>
      apiClient.post(`/investments/${investmentId}/transactions`, data),
    update: (investmentId, transactionId, data) =>
      apiClient.put(`/investments/${investmentId}/transactions/${transactionId}`, data),
    delete: (investmentId, transactionId) =>
      apiClient.delete(`/investments/${investmentId}/transactions/${transactionId}`)
  },

  investmentIncomes: {
    getAll: async (filters = {}, options) => {
      const params = new URLSearchParams()
      for (const [key, value] of Object.entries(filters)) {
        if (value !== undefined && value !== null && value !== '' && value !== 'all') {
          params.set(key, value)
        }
      }
      const query = params.toString()
      return asList(await apiClient.get(`/investment-incomes${query ? `?${query}` : ''}`, options))
    },
    getByInvestment: async (investmentId, options) =>
      asList(await apiClient.get(`/investments/${investmentId}/incomes`, options)),
    create: (investmentId, data) =>
      apiClient.post(`/investments/${investmentId}/incomes`, data),
    update: (investmentId, incomeId, data) =>
      apiClient.put(`/investments/${investmentId}/incomes/${incomeId}`, data),
    delete: (investmentId, incomeId) =>
      apiClient.delete(`/investments/${investmentId}/incomes/${incomeId}`),
    sync: (investmentId) =>
      apiClient.post(`/investments/${investmentId}/incomes/sync`, {})
  },

  investmentAllocation: {
    getTargets: async (options) =>
      asList(await apiClient.get('/investment-allocation-targets', options)),
    setTargets: targets =>
      apiClient.put('/investment-allocation-targets', { targets })
  },

  marketData: {
    refreshQuotes: (force = false) => apiClient.post('/market-data/quotes/refresh', { force }, { timeoutMs: 120000 }),
    getQuote: (ticker, options) => apiClient.get(`/market-data/quotes/${encodeURIComponent(ticker)}`, options),
    getPriceHistory: async (investmentId, options) =>
      asList(await apiClient.get(`/market-data/investments/${investmentId}/price-history`, options)),
    syncPriceHistory: (investmentId, range = '3mo') =>
      apiClient.post(`/market-data/investments/${investmentId}/price-history/refresh`, { range }, { timeoutMs: 120000 }),
    getBenchmarks: async (params = {}, options) => {
      const search = new URLSearchParams()
      if (params.from) search.set('from', params.from)
      if (params.to) search.set('to', params.to)
      const query = search.toString()
      return asList(await apiClient.get(`/market-data/benchmarks${query ? `?${query}` : ''}`, options))
    },
    refreshBenchmarks: payload =>
      apiClient.post('/market-data/benchmarks/refresh', payload, { timeoutMs: 120000 })
  },

  recurringBills: {
    getAll: async (options) =>
      asList(await apiClient.get('/recurring-bills', options)).map(normalizeBill),
    getById: async (id, options) =>
      normalizeBill(await apiClient.get(`/recurring-bills/${id}`, options)),
    getUpcoming: async (days = 15, referenceDate = new Date(), options = {}) => {
      const { bills } = await loadBillsWithTransactions(options)
      const startMonth = monthOf(referenceDate)
      const endDate = new Date(referenceDate)
      endDate.setDate(endDate.getDate() + Math.max(0, Number(days) || 0))
      const transactions = await dataService.transactions.getRange(
        shiftMonth(startMonth, -1), monthOf(endDate), options
      )
      return getUpcomingOccurrences(bills, transactions, days, referenceDate)
    },
    getOccurrences: async (billId, periodStart, periodEnd, options = {}) => {
      const [bill, transactions] = await Promise.all([
        dataService.recurringBills.getById(billId, options),
        dataService.transactions.getRange(
          shiftMonth(monthOf(periodStart), -1), monthOf(periodEnd), options
        )
      ])
      return getBillOccurrences(bill, transactions, periodStart, periodEnd)
    },
    getNextOccurrence: async (billId, referenceDate = new Date(), options = {}) => {
      const end = new Date(referenceDate)
      end.setDate(end.getDate() + 400)
      const [bill, transactions] = await Promise.all([
        dataService.recurringBills.getById(billId, options),
        dataService.transactions.getRange(
          shiftMonth(monthOf(referenceDate), -1), monthOf(end), options
        )
      ])
      return getNextOccurrenceForBill(bill, transactions, referenceDate)
    },
    // Helpers puros mantidos para telas que já têm os dados carregados.
    addPeriod: (date, frequency, preferredDay) =>
      addRecurringPeriod(date, frequency, preferredDay),
    generateOccurrences: (bill, startDate, endDate, periodStart, periodEnd, transactions = []) =>
      generateOccurrences(bill, startDate, endDate, periodStart, periodEnd, transactions),
    create: async bill =>
      normalizeBill(await apiClient.post('/recurring-bills', billPayload(bill))),
    update: async (id, updates) => {
      const current = await apiClient.get(`/recurring-bills/${id}`)
      const merged = { ...current, ...updates }
      return normalizeBill(
        await apiClient.put(`/recurring-bills/${id}`, billPayload(merged))
      )
    },
    delete: id => apiClient.delete(`/recurring-bills/${id}`),
    setOccurrenceAmount: (billId, occurrenceDate, amount) =>
      apiClient.put(
        `/recurring-bills/${billId}/occurrences/${toDateOnlyString(occurrenceDate)}/amount`,
        { amount: Number(amount) }
      ),
    toggleOccurrencePaid: (billId, occurrenceDate, paid) => {
      const date = toDateOnlyString(occurrenceDate)
      return paid
        ? apiClient.patch(`/recurring-bills/${billId}/occurrences/${date}/payment`)
        : apiClient.delete(`/recurring-bills/${billId}/occurrences/${date}/payment`)
    }
  },

  calculations
}

export default dataService
