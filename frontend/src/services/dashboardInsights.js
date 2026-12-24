import { parseDateOnly, toDateOnlyString } from './recurringOccurrences.js'
import { getSavingsRate } from './dashboardSummary.js'

const ONE_DAY_MS = 24 * 60 * 60 * 1000
const TONE_ORDER = { danger: 0, warning: 1, info: 2, positive: 3 }

function formatPercent(value) {
  const absolute = Math.abs(Number(value) || 0)
  return Number.isInteger(absolute)
    ? String(absolute)
    : absolute.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
}

function formatDateOnly(dateString) {
  const date = parseDateOnly(dateString)
  if (!date) return ''
  return date.toLocaleDateString('pt-BR')
}

function getCurrentMonth(today) {
  const date = parseDateOnly(today) || parseDateOnly(new Date())
  return toDateOnlyString(date).slice(0, 7)
}

function buildBudgetInsights(budgetProgress, formatMoney, selectedMonth) {
  return (budgetProgress || [])
    .filter(budget => Number(budget?.percentage) >= 80)
    .sort((a, b) => Number(b.percentage) - Number(a.percentage))
    .map(budget => {
      const percentage = Math.round(Number(budget.percentage) || 0)
      const danger = percentage >= 100
      const name = budget.categoryName || 'Categoria'
      return {
        id: `budget-${budget.id}`,
        kind: 'budget',
        tone: danger ? 'danger' : 'warning',
        title: `${danger ? 'Orçamento estourado' : 'Orçamento em risco'}: ${name}`,
        detail: `${percentage}% utilizado — ${formatMoney(budget.spent)} de ${formatMoney(budget.limit)} (${selectedMonth}).`,
        action: { page: 'budgets' }
      }
    })
}

function buildBillInsights(upcomingBills, selectedMonth, today, formatMoney) {
  if (selectedMonth !== getCurrentMonth(today)) return []

  const todayDate = parseDateOnly(today) || parseDateOnly(new Date())
  return (upcomingBills || [])
    .filter(bill => bill && bill.status !== 'paid' && bill.status !== 'completed')
    .map(bill => {
      const dueDate = parseDateOnly(bill.dueDate)
      if (!dueDate) return null
      const diffDays = Math.round((dueDate.getTime() - todayDate.getTime()) / ONE_DAY_MS)
      if (diffDays > 7) return null

      const overdue = diffDays < 0
      const when = overdue
        ? `Atrasada há ${Math.abs(diffDays)} dia${Math.abs(diffDays) === 1 ? '' : 's'}`
        : diffDays === 0
          ? 'Vence hoje'
          : `Vence em ${diffDays} dia${diffDays === 1 ? '' : 's'}`
      return {
        id: `bill-${bill.id || bill.billId || bill.dueDate}`,
        kind: 'bill',
        tone: overdue ? 'danger' : 'warning',
        title: `${overdue ? 'Conta atrasada' : 'Conta próxima do vencimento'}: ${bill.description}`,
        detail: `${formatMoney(bill.amount)} · ${when} (${formatDateOnly(bill.dueDate)}).`,
        action: { page: 'recurring-bills' },
        _dueDate: bill.dueDate
      }
    })
    .filter(Boolean)
    .sort((a, b) => String(a._dueDate).localeCompare(String(b._dueDate)))
    .map(({ _dueDate, ...insight }) => insight)
}

function buildCategoryInsight(monthlyExpenses, previousMonthExpenses, selectedMonth, formatMoney) {
  const previousById = new Map(
    (previousMonthExpenses || []).map(category => [category.id, Number(category.total) || 0])
  )

  let largestIncrease = null
  let largestDecrease = null

  ;(monthlyExpenses || []).forEach(category => {
    const current = Number(category.total) || 0
    const previous = previousById.get(category.id) || 0
    if (current <= 0 || previous <= 0) return

    const percent = Math.round(((current - previous) / previous) * 1000) / 10
    const candidate = { category, current, previous, percent }

    if (percent > 0 && (!largestIncrease || percent > largestIncrease.percent)) {
      largestIncrease = candidate
    }
    if (percent < 0 && (!largestDecrease || percent < largestDecrease.percent)) {
      largestDecrease = candidate
    }
  })

  const selected = largestIncrease || largestDecrease
  if (!selected) return null

  const increased = Boolean(largestIncrease)
  return {
    id: `category-${selected.category.id}`,
    kind: 'category',
    tone: increased ? 'warning' : 'positive',
    title: `${increased ? 'Despesa em alta' : 'Despesa em queda'}: ${selected.category.name}`,
    detail: `${formatPercent(selected.percent)}% vs. mês anterior (${formatMoney(selected.current)}).`,
    action: {
      page: 'transactions',
      filters: {
        type: 'expense',
        categoryId: selected.category.id,
        monthYear: selectedMonth
      }
    }
  }
}

function buildSavingsInsight(monthlyIncome, monthlyBalance, formatMoney) {
  if ((Number(monthlyIncome) || 0) <= 0) return null

  const income = Number(monthlyIncome)
  const balance = Number(monthlyBalance) || 0
  if (balance < 0) {
    return {
      id: 'savings',
      kind: 'savings',
      tone: 'danger',
      title: 'Mês no vermelho',
      detail: `As despesas superaram as receitas em ${formatMoney(Math.abs(balance))}.`
    }
  }

  const rate = getSavingsRate(income, balance) ?? 0
  if (rate >= 20) {
    return {
      id: 'savings',
      kind: 'savings',
      tone: 'positive',
      title: 'Boa taxa de poupança',
      detail: `Você poupou ${rate}% da renda este mês (${formatMoney(balance)}).`
    }
  }

  return {
    id: 'savings',
    kind: 'savings',
    tone: 'info',
    title: `Taxa de poupança de ${rate}%`,
    detail: `Sobrou ${rate}% da renda este mês (${formatMoney(balance)}).`
  }
}

export function buildDashboardInsights({
  monthlyIncome = 0,
  monthlyBalance = 0,
  monthlyExpenses = [],
  previousMonthExpenses = [],
  budgetProgress = [],
  upcomingBills = [],
  selectedMonth,
  today = new Date(),
  formatMoney = String
} = {}) {
  const insights = [
    ...buildBudgetInsights(budgetProgress, formatMoney, selectedMonth),
    ...buildBillInsights(upcomingBills, selectedMonth, today, formatMoney),
    buildCategoryInsight(monthlyExpenses, previousMonthExpenses, selectedMonth, formatMoney),
    buildSavingsInsight(monthlyIncome, monthlyBalance, formatMoney)
  ].filter(Boolean)

  return insights
    .sort((a, b) => (TONE_ORDER[a.tone] ?? 9) - (TONE_ORDER[b.tone] ?? 9))
    .slice(0, 4)
}
