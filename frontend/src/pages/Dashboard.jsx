import { useCallback, useEffect, useMemo, useState } from 'react'
import { ChevronDown, ChevronUp, HelpCircle } from 'lucide-react'
import { dataService } from '../services/dataService'
import { useAsyncData } from '../hooks/useAsyncData'
import { usePersistentState } from '../hooks/usePersistentState'
import { useMonth } from '../context/monthState'
import { useSession } from '../context/sessionState'
import { useTransactionUndo } from '../context/transactionUndoContext'
import { useValueVisibility, maskValue } from '../context/valueVisibility'
import { formatCurrency, getMonthName } from '../utils/formatters'
import { getBudgetProgress, getExpensesByCategory, getGoalProgress } from '../services/calculations'
import { buildDashboardInsights } from '../services/dashboardInsights'
import { getFutureMonthsForecast, getCreditCardDueDate } from '../services/futureBills'
import { buildCashFlowProjection } from '../services/cashFlowProjection'
import {
  getComparison,
  getAccumulatedCashBalance,
  getMonthTotals,
  getMonthlyTrend,
  getRecentTransactionsForMonth,
  getSavingsRate,
  getTrendTone,
  shiftMonth
} from '../services/dashboardSummary'
import { getUpcomingOccurrences } from '../services/recurringOccurrences'
import { createDefaultFilters, createDrillDownFilters } from '../services/transactionFilters'
import { readSessionState, writeSessionState } from '../services/uiState'
import StatCard from '../components/dashboard/StatCard'
import AnimatedCurrency from '../components/dashboard/AnimatedCurrency'
import DashboardInsights from '../components/dashboard/DashboardInsights'
import DashboardPeriodToolbar from '../components/dashboard/DashboardPeriodToolbar'
import DashboardSkeleton from '../components/dashboard/DashboardSkeleton'
import BudgetProgress from '../components/dashboard/BudgetProgress'
import ExpenseChart from '../components/dashboard/ExpenseChart'
import MonthlyTrendChart from '../components/dashboard/MonthlyTrendChart'
import GoalsWidget from '../components/dashboard/GoalsWidget'
import PortfolioWidget from '../components/dashboard/PortfolioWidget'
import RecentTransactions from '../components/dashboard/RecentTransactions'
import DashboardSmartWidgets from '../components/dashboard/DashboardSmartWidgets'
import CashFlowProjectionCard from '../components/dashboard/CashFlowProjectionCard'
import TransactionsSmartBar from '../components/transactions/TransactionsSmartBar'
import RecurringBills from '../components/recurring-bills/RecurringBills'
import { Button, useFeedback, ErrorState, EyeToggleIcon } from '../components/common'
import { TransactionFormModal } from '../components/transactions/TransactionFormModal'
import '../App.css'

const EMPTY_DATA = {
  transactions: [],
  budgets: [],
  categories: [],
  bills: [],
  goals: [],
  investmentOverview: {},
  creditCards: [],
  invoicePayments: []
}

function formatChangePercent(changePercent) {
  const absolute = Math.abs(Number(changePercent) || 0)
  const digits = Number.isInteger(absolute) ? 0 : 1
  return `${absolute.toLocaleString('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: 1 })}%`
}

function buildCardTrend(metric, comparison) {
  if (comparison.direction === 'none') {
    return {
      direction: 'none',
      tone: 'neutral',
      label: comparison.label === 'Sem variação' ? 'Sem variação' : 'Sem base'
    }
  }

  if (comparison.direction === 'flat') {
    return {
      direction: 'flat',
      tone: 'neutral',
      label: 'Estável'
    }
  }

  return {
    direction: comparison.direction,
    tone: getTrendTone(metric, comparison.direction),
    label: formatChangePercent(comparison.changePercent)
  }
}

// O backend ainda não guarda nome (User só tem e-mail), então o teste usa
// user.name se existir no futuro e, senão, deriva o primeiro nome do e-mail.
function getFirstName(user) {
  const directName = [user?.name, user?.firstName, user?.displayName]
    .find((value) => typeof value === 'string' && value.trim())
  if (directName) return directName.trim().replace(/\s+/gu, ' ')

  const emailLocalPart = typeof user?.email === 'string' ? user.email.split('@')[0] : ''
  if (emailLocalPart.toLowerCase() === 'thierrybarreto793') return 'Thierry Barreto'
  const nameParts = emailLocalPart
    .replace(/([\p{Ll}\d])([\p{Lu}])/gu, '$1 $2')
    .split(/[^\p{L}]+/u)
    .filter(Boolean)
  if (!nameParts.length) return null
  return nameParts
    .map(part => `${part.charAt(0).toUpperCase()}${part.slice(1).toLowerCase()}`)
    .join(' ')
}

function comparisonHint(comparison, previousMonthLabel) {
  const month = previousMonthLabel.toLowerCase()
  if (comparison.direction === 'none') {
    return comparison.label === 'Sem variação'
      ? `Mesmo volume de ${month}`
      : `Sem base em ${month}`
  }
  return `vs. ${month}`
}

function Dashboard({ onNavigate }) {
  const { user } = useSession()
  const firstName = getFirstName(user)
  const { notify } = useFeedback()
  const scheduleUndo = useTransactionUndo()
  const { hideValues, toggleHideValues } = useValueVisibility()
  const { month: mesSelecionado, setMonth: setMesSelecionado } = useMonth()
  const [isTransactionModalOpen, setIsTransactionModalOpen] = useState(false)
  const [busyBillId, setBusyBillId] = useState(null)
  const [showWidgets, setShowWidgets] = usePersistentState('dashboard:show-widgets', false)
  const [todayIso] = useState(() => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date()))
  const currentMonth = todayIso.slice(0, 7)

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return
      const tag = event.target?.tagName?.toLowerCase()
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || event.target?.isContentEditable) return
      if (event.key === 'n' || event.key === 'N') {
        event.preventDefault()
        setIsTransactionModalOpen(true)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const { data, loading, error, reload } = useAsyncData(async ({ signal }) => {
    const fromMonth = [shiftMonth(mesSelecionado, -12), shiftMonth(currentMonth, -1)].sort()[0]
    const toMonth = [shiftMonth(mesSelecionado, 2), shiftMonth(currentMonth, 4)].sort().at(-1)
    const [transactions, budgets, categories, bills, goals, investmentOverview, creditCards, invoicePayments] = await Promise.all([
      dataService.transactions.getRange(fromMonth, toMonth, { signal }),
      dataService.budgets.getAll({ signal }),
      dataService.categories.getAll({ signal }),
      dataService.recurringBills.getAll({ signal }),
      dataService.goals.getAll({ signal }),
      dataService.investments.getOverview({ signal }),
      dataService.creditCards.getAll({ signal }),
      dataService.creditCards.getInvoicePayments(fromMonth, toMonth, { signal })
    ])
    return { transactions, budgets, categories, bills, goals, investmentOverview, creditCards, invoicePayments }
  }, [mesSelecionado])

  const transactions = data?.transactions ?? EMPTY_DATA.transactions
  const budgets = data?.budgets ?? EMPTY_DATA.budgets
  const categories = data?.categories ?? EMPTY_DATA.categories
  const bills = data?.bills ?? EMPTY_DATA.bills
  const goals = data?.goals ?? EMPTY_DATA.goals
  const investmentOverview = data?.investmentOverview ?? EMPTY_DATA.investmentOverview
  const creditCards = data?.creditCards ?? EMPTY_DATA.creditCards
  const invoicePayments = data?.invoicePayments ?? EMPTY_DATA.invoicePayments

  const formatMoney = useCallback(
    (value) => maskValue(formatCurrency(Number(value) || 0), hideValues),
    [hideValues]
  )

  const previousMonth = useMemo(() => shiftMonth(mesSelecionado, -1), [mesSelecionado])
  const previousMonthLabel = getMonthName(Number(previousMonth.split('-')[1]))

  const monthlyTransactions = useMemo(
    () => transactions.filter(transaction => String(transaction.date || '').startsWith(mesSelecionado)),
    [transactions, mesSelecionado]
  )

  const monthlyExpenses = useMemo(
    () => monthlyTransactions.filter(transaction => transaction.type === 'expense'),
    [monthlyTransactions]
  )

  const monthlyTotals = useMemo(
    () => getMonthTotals(transactions, mesSelecionado, invoicePayments),
    [transactions, mesSelecionado, invoicePayments]
  )

  const previousMonthTotals = useMemo(
    () => getMonthTotals(transactions, previousMonth, invoicePayments),
    [transactions, previousMonth, invoicePayments]
  )

  const accumulatedBalance = useMemo(
    () => getAccumulatedCashBalance(transactions, invoicePayments),
    [transactions, invoicePayments]
  )

  const monthlyInvestmentTotal = Number(investmentOverview.summary?.monthlyTotals?.[mesSelecionado]) || 0
  const previousMonthInvestmentTotal = Number(investmentOverview.summary?.monthlyTotals?.[previousMonth]) || 0
  const portfolioNetInvested = Number(investmentOverview.summary?.netInvested) || 0
  const dashboardGoalSummary = useMemo(() => {
    const progress = getGoalProgress(goals)
    const nextGoal = progress
      .filter(goal => !goal.isCompleted)
      .sort((a, b) => (a.deadline ? 0 : 1) - (b.deadline ? 0 : 1) || String(a.deadline || '').localeCompare(String(b.deadline || '')))[0]
    if (nextGoal) return `${nextGoal.name}: ${nextGoal.percentage}%`
    if (progress.length > 0) return `${progress.length} ${progress.length === 1 ? 'meta concluída' : 'metas concluídas'}`
    return 'Nenhuma meta cadastrada'
  }, [goals])

  const savingsRate = getSavingsRate(monthlyTotals.income, monthlyTotals.balance)
  const balanceComparison = getComparison(monthlyTotals.balance, previousMonthTotals.balance, previousMonthLabel)
  const incomeComparison = getComparison(monthlyTotals.income, previousMonthTotals.income, previousMonthLabel)
  const expenseComparison = getComparison(monthlyTotals.expense, previousMonthTotals.expense, previousMonthLabel)
  const investmentComparison = getComparison(monthlyInvestmentTotal, previousMonthInvestmentTotal, previousMonthLabel)

  const budgetsOfMonth = useMemo(
    () => budgets.filter(budget => budget.monthYear === mesSelecionado),
    [budgets, mesSelecionado]
  )

  const budgetProgress = useMemo(() => {
    const progress = getBudgetProgress(budgetsOfMonth, monthlyTransactions, categories)
    return [...progress].sort((a, b) => (Number(b.percentage) || 0) - (Number(a.percentage) || 0))
  }, [budgetsOfMonth, monthlyTransactions, categories])

  const totalBudgetLimit = budgetProgress.reduce((sum, budget) => sum + budget.limit, 0)
  const totalBudgetSpent = budgetProgress.reduce((sum, budget) => sum + budget.spent, 0)

  const { referenceDate, monthEndDate } = useMemo(() => {
    const [refYear, refMonth] = mesSelecionado.split('-').map(Number)
    return {
      referenceDate: new Date(refYear, refMonth - 1, 1),
      monthEndDate: new Date(refYear, refMonth, 0)
    }
  }, [mesSelecionado])

  const upcomingBills = useMemo(
    () => getUpcomingOccurrences(bills, transactions, 60, referenceDate)
      .filter(bill => {
        const billDate = new Date(`${bill.dueDate}T00:00:00`)
        return billDate <= monthEndDate
      }),
    [bills, transactions, referenceDate, monthEndDate]
  )

  const monthlyExpensesByCategory = useMemo(
    () => getExpensesByCategory(monthlyExpenses, categories),
    [monthlyExpenses, categories]
  )

  const previousMonthExpensesByCategory = useMemo(() => {
    const previousExpenses = transactions.filter(
      transaction => String(transaction.date || '').startsWith(previousMonth) && transaction.type === 'expense'
    )
    return getExpensesByCategory(previousExpenses, categories)
  }, [transactions, previousMonth, categories])

  const insights = useMemo(() => buildDashboardInsights({
    monthlyIncome: monthlyTotals.income,
    monthlyBalance: monthlyTotals.balance,
    monthlyExpenses: monthlyExpensesByCategory,
    previousMonthExpenses: previousMonthExpensesByCategory,
    budgetProgress,
    upcomingBills,
    selectedMonth: mesSelecionado,
    formatMoney
  }), [
    monthlyTotals.income,
    monthlyTotals.balance,
    monthlyExpensesByCategory,
    previousMonthExpensesByCategory,
    budgetProgress,
    upcomingBills,
    mesSelecionado,
    formatMoney
  ])

  useEffect(() => {
    window.dispatchEvent(new CustomEvent('monevo:alerts-updated', { detail: { insights } }))
  }, [insights])

  useEffect(() => {
    const refreshInvoiceBalances = () => reload()
    window.addEventListener('nx-finance:invoice-payments-updated', refreshInvoiceBalances)
    return () => window.removeEventListener('nx-finance:invoice-payments-updated', refreshInvoiceBalances)
  }, [reload])

  const monthlyTrend = useMemo(
    () => getMonthlyTrend(transactions, mesSelecionado, 12, invoicePayments),
    [transactions, mesSelecionado, invoicePayments]
  )

  const recentTransactions = useMemo(
    () => getRecentTransactionsForMonth(transactions, mesSelecionado, 6),
    [transactions, mesSelecionado]
  )

  const handleDrillDown = useCallback((options = {}) => {
    const targetMonth = options.monthYear || mesSelecionado
    const currentFilters = readSessionState('transactions:filters', createDefaultFilters)
    const nextFilters = createDrillDownFilters(currentFilters, {
      type: options.type || 'all',
      categoryId: options.categoryId || null,
      monthYear: targetMonth
    })
    writeSessionState('transactions:filters', nextFilters)
    setMesSelecionado(targetMonth)
    onNavigate?.('transactions')
  }, [mesSelecionado, onNavigate, setMesSelecionado])

  const handleInsightAction = useCallback((action) => {
    if (!action) return

    if (action.page === 'transactions') {
      const filters = action.filters || {}
      handleDrillDown({
        type: filters.type || 'all',
        categoryId: filters.categoryId || null,
        monthYear: filters.monthYear || mesSelecionado
      })
      return
    }

    onNavigate?.(action.page)
  }, [handleDrillDown, mesSelecionado, onNavigate])

  const handleTransactionSaved = (savedTransaction, created, wasCreated) => {
    reload()
    if (savedTransaction?.date) {
      setMesSelecionado(savedTransaction.date.slice(0, 7))
    }
    if (wasCreated) scheduleUndo(created, created.length > 1 ? 'Compra parcelada salva.' : 'Movimentação salva.')
    else notify('Movimentação atualizada.')
  }

  useEffect(() => {
    const refreshTransactions = () => { void reload() }
    window.addEventListener('nx-finance:transactions-updated', refreshTransactions)
    return () => window.removeEventListener('nx-finance:transactions-updated', refreshTransactions)
  }, [reload])

  const handleToggleBill = async (bill) => {
    if (busyBillId) return

    setBusyBillId(bill.id)
    const willBePaid = bill.status !== 'paid'

    try {
      const result = await dataService.recurringBills.toggleOccurrencePaid(
        bill.billId,
        bill.dueDate,
        willBePaid
      )

      if (!willBePaid) {
        notify(result?.message || 'Pagamento desmarcado.', { tone: 'info' })
      } else {
        if (result?.created && result.transaction) scheduleUndo(result.transaction, 'Pagamento registrado e despesa criada.')
        else notify('Pagamento já registrado; nenhuma nova despesa foi criada.', { tone: 'success' })
      }

      reload()
    } catch (toggleError) {
      notify(toggleError?.message || 'Não foi possível atualizar o pagamento.', { tone: 'error' })
    } finally {
      setBusyBillId(null)
    }
  }

  const futureForecast = useMemo(
    () => getFutureMonthsForecast(transactions, bills, categories, mesSelecionado, 2, creditCards),
    [transactions, bills, categories, mesSelecionado, creditCards]
  )
  const cashFlowProjection = useMemo(() => {
    const paidInvoiceKeys = new Set(invoicePayments.map(payment => `${payment.creditCardId}:${payment.periodEnd}`))
    const forecast = getFutureMonthsForecast(transactions, bills, categories, currentMonth, 4, creditCards, paidInvoiceKeys)
    const events = []
    const cardTotals = new Map()
    const cardMap = new Map(creditCards.map(card => [card.id, card]))

    for (const month of forecast) {
      for (const item of month.items) {
        if (item.source === 'credit-card' && item.creditCardId && item.periodEnd) {
          const key = `${item.creditCardId}:${item.periodEnd}`
          const current = cardTotals.get(key) || { creditCardId: item.creditCardId, periodEnd: item.periodEnd, amount: 0 }
          current.amount += Number(item.amount) || 0
          cardTotals.set(key, current)
          continue
        }
        if (!['income', 'scheduled', 'recurring'].includes(item.source) || item.date < todayIso) continue
        if (item.source !== 'recurring' && item.date === todayIso) continue
        events.push({ date: item.date, amount: item.amount, type: item.source === 'income' ? 'income' : 'expense', label: item.description })
      }
    }

    for (const invoice of cardTotals.values()) {
      const card = cardMap.get(invoice.creditCardId)
      const dueDate = card ? getCreditCardDueDate(invoice.periodEnd, card) : ''
      if (dueDate >= todayIso && invoice.amount > 0) {
        events.push({ date: dueDate, amount: invoice.amount, type: 'expense', label: `Fatura ${card.name}` })
      }
    }

    const balanceTransactions = transactions.filter(transaction => String(transaction.date || '').slice(0, 10) <= todayIso)
    const balancePayments = invoicePayments.filter(payment => String(payment.paidAt || `${payment.paidMonth || ''}-01`).slice(0, 10) <= todayIso)
    return buildCashFlowProjection({
      currentBalance: getAccumulatedCashBalance(balanceTransactions, balancePayments),
      startDate: todayIso,
      horizonDays: 90,
      events
    })
  }, [transactions, bills, categories, currentMonth, creditCards, invoicePayments, todayIso])
  const currentMonthPendingBills = futureForecast[0]?.recurringTotal ?? 0
  const freeBalance = monthlyTotals.balance - currentMonthPendingBills
  const nextMonthForecast = futureForecast[1] ?? { total: 0, items: [] }
  const invoicePaymentMetric = monthlyTotals.cardPayments > 0
    ? <span><span>Faturas pagas</span><strong>{formatMoney(monthlyTotals.cardPayments)}</strong></span>
    : <span><span>Cartão</span><strong>desconta ao pagar</strong></span>

  const stats = [
    {
      id: 'balance',
      type: 'balance',
      title: 'Saldo do mês',
      featured: true,
      value: <AnimatedCurrency value={monthlyTotals.balance} />,
      secondary: currentMonthPendingBills > 0
        ? <span className="stat-card-secondary-metrics">
            {invoicePaymentMetric}
            <span><span>Livre</span><strong>{formatMoney(freeBalance)}</strong></span>
            <span><span>Contas a pagar</span><strong>{formatMoney(currentMonthPendingBills)}</strong></span>
            <span><span>Poupança</span><strong>{savingsRate === null ? '—' : `${savingsRate}%`}</strong></span>
          </span>
        : <span className="stat-card-secondary-metrics">
            {invoicePaymentMetric}
            <span><span>Poupança</span><strong>{savingsRate === null ? '—' : `${savingsRate}%`}</strong></span>
            <span><span>Acumulado</span><strong>{formatMoney(accumulatedBalance)}</strong></span>
          </span>,
      hint: comparisonHint(balanceComparison, previousMonthLabel),
      trend: buildCardTrend('balance', balanceComparison),
      actionLabel: 'Ver extrato',
      onAction: () => handleDrillDown({ type: 'all', monthYear: mesSelecionado })
    },
    {
      id: 'income',
      type: 'income',
      title: 'Receitas do mês',
      value: <AnimatedCurrency value={monthlyTotals.income} />,
      hint: comparisonHint(incomeComparison, previousMonthLabel),
      trend: buildCardTrend('income', incomeComparison),
      actionLabel: 'Ver receitas',
      onAction: () => handleDrillDown({ type: 'income', monthYear: mesSelecionado })
    },
    {
      id: 'expense',
      type: 'expense',
      title: 'Despesas lançadas',
      value: <AnimatedCurrency value={monthlyTotals.expense} />,
      hint: comparisonHint(expenseComparison, previousMonthLabel),
      trend: buildCardTrend('expense', expenseComparison),
      actionLabel: 'Ver despesas',
      onAction: () => handleDrillDown({ type: 'expense', monthYear: mesSelecionado })
    },
    {
      id: 'investment',
      type: 'investment',
      title: 'Investimentos do mês',
      value: <AnimatedCurrency value={monthlyInvestmentTotal} />,
      secondary: `Total investido: ${formatMoney(portfolioNetInvested)}`,
      hint: comparisonHint(investmentComparison, previousMonthLabel),
      trend: buildCardTrend('investment', investmentComparison),
      actionLabel: 'Ver investimentos',
      onAction: () => handleDrillDown({ type: 'investment', monthYear: mesSelecionado })
    }
  ]

  return (
    <div className="page-container">
      <header className="dashboard-header">
        <div className="dashboard-header-content">
          <h1 className="dashboard-header-title">{firstName ? `Olá, ${firstName}` : 'Olá!'}</h1>
          <p className="dashboard-header-subtitle">Acompanhe sua saúde financeira</p>
        </div>
        <div className="dashboard-header-actions">
          <Button variant="secondary" onClick={() => onNavigate?.('transactions')}>
            Extrato
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={toggleHideValues}
            aria-label={hideValues ? 'Mostrar valores' : 'Ocultar valores'}
            aria-pressed={hideValues}
            title={hideValues ? 'Mostrar valores' : 'Ocultar valores'}
          >
            <EyeToggleIcon size={20} hidden={hideValues} />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => window.dispatchEvent(new CustomEvent('monevo:command', { detail: { id: 'open-help' } }))}
            aria-label="Atalhos de teclado"
            title="Atalhos de teclado (Shift+?)"
          >
            <HelpCircle size={18} strokeWidth={2} aria-hidden="true" />
          </Button>
          <Button
            variant="primary"
            onClick={() => setIsTransactionModalOpen(true)}
            title="Nova movimentação (atalho: N)"
          >
            Nova movimentação
          </Button>
        </div>
      </header>

      <DashboardPeriodToolbar
        month={mesSelecionado}
        onChange={setMesSelecionado}
      />

      <TransactionsSmartBar
        categories={categories}
        creditCards={data?.creditCards || []}
        showSavedViews={false}
        onQuickCreate={async (payload) => {
          const created = payload.installments
            ? await dataService.transactions.createInstallments(payload.installments)
            : await dataService.transactions.create(payload)
          scheduleUndo(created, payload.installments ? 'Compra parcelada salva.' : 'Movimentação salva.')
          await reload()
        }}
        onNotify={notify}
      />

      {error && <ErrorState message={error.message} onRetry={reload} />}
      {!error && loading && !data && <DashboardSkeleton />}

      {data && (
        <>
          <section className="cards-container" aria-label="Indicadores financeiros">
            {stats.map((stat) => (
              <StatCard
                key={stat.id}
                title={stat.title}
                value={stat.value}
                hint={stat.hint}
                secondary={stat.secondary}
                type={stat.type}
                featured={stat.featured}
                trend={stat.trend}
                actionLabel={stat.actionLabel}
                onAction={stat.onAction}
              />
            ))}
          </section>

          {(nextMonthForecast.total > 0 || nextMonthForecast.incomeTotal > 0) && (
            <div className="dashboard-future-strip">
              <div className="dashboard-future-strip-info">
                <span className="dashboard-future-strip-label">Próximo mês (previsto):</span>
                {nextMonthForecast.total > 0 ? (
                  <strong className="dashboard-future-strip-value">Despesas {formatMoney(nextMonthForecast.total)}</strong>
                ) : (
                  <strong className="dashboard-future-strip-value is-income">Receitas {formatMoney(nextMonthForecast.incomeTotal)}</strong>
                )}
                {nextMonthForecast.total > 0 && nextMonthForecast.incomeTotal > 0 && (
                  <span className="dashboard-future-strip-meta">
                    Receitas {formatMoney(nextMonthForecast.incomeTotal)} · saldo previsto {formatMoney(nextMonthForecast.projectedBalance)}
                  </span>
                )}
                <span className="dashboard-future-strip-meta">
                  · {nextMonthForecast.items.length} {nextMonthForecast.items.length === 1 ? 'lançamento' : 'lançamentos'}
                </span>
              </div>
              <Button variant="ghost" size="sm" onClick={() => onNavigate?.('future-bills')}>
                Ver previsão →
              </Button>
            </div>
          )}

          <DashboardInsights insights={insights} onAction={handleInsightAction} />

          <div className="dashboard-main-grid">
            <section className="section" aria-labelledby="budget-title">
              <div className="section-header">
                <div>
                  <h2 id="budget-title" className="section-title">Resumo do orçamento</h2>
                  <p className="section-subtitle">Veja quais categorias estão perto de passar do limite</p>
                </div>
              </div>
              <BudgetProgress
                budgets={budgetProgress}
                totalLimit={totalBudgetLimit}
                totalSpent={totalBudgetSpent}
                currencyFormatter={formatMoney}
                onManage={() => onNavigate?.('budgets')}
              />
            </section>

            <section className="section" aria-labelledby="expenses-title">
              <div className="section-header">
                <div>
                  <h2 id="expenses-title" className="section-title">Distribuição de despesas</h2>
                  <p className="section-subtitle">Participação de cada categoria no mês</p>
                </div>
              </div>
              <ExpenseChart
                expenses={monthlyExpenses}
                categories={categories}
                currencyFormatter={formatMoney}
                onSelectCategory={(category) => handleDrillDown({
                  type: 'expense',
                  categoryId: category.id,
                  monthYear: mesSelecionado
                })}
                onViewAll={() => handleDrillDown({ type: 'expense', monthYear: mesSelecionado })}
              />
            </section>
          </div>

          <MonthlyTrendChart
            trend={monthlyTrend}
            formatMoney={formatMoney}
            onSelectMonth={(monthYear) => handleDrillDown({ type: 'all', monthYear })}
          />

          <div className="dashboard-secondary-grid">
            <section aria-label="Contas recorrentes">
              <RecurringBills
                bills={upcomingBills}
                selectedMonth={mesSelecionado}
                currencyFormatter={formatMoney}
                onManage={() => onNavigate?.('recurring-bills')}
                onTogglePaid={handleToggleBill}
                busyId={busyBillId}
              />
            </section>

            <RecentTransactions
              transactions={recentTransactions}
              categories={categories}
              formatMoney={formatMoney}
              onViewAll={() => handleDrillDown({ type: 'all', monthYear: mesSelecionado })}
              onNewTransaction={() => setIsTransactionModalOpen(true)}
            />
          </div>

          <section className="dashboard-widgets-collapsible" aria-label="Metas e carteira de investimentos">
            <button
              type="button"
              className="dashboard-widgets-toggle"
              onClick={() => setShowWidgets(prev => !prev)}
              aria-expanded={showWidgets}
            >
              <span className="dashboard-widgets-toggle-copy">
                <span className="dashboard-widgets-toggle-title">Metas e investimentos</span>
                <span className="dashboard-widgets-toggle-summary">
                  <span>Meta: {dashboardGoalSummary}</span>
                  <span>
                    Patrimônio: {investmentOverview.summary?.currentValue !== null && investmentOverview.summary?.currentValue !== undefined
                      ? formatMoney(investmentOverview.summary.currentValue)
                      : 'Sem investimentos cadastrados'}
                  </span>
                </span>
              </span>
              {showWidgets ? <ChevronUp size={18} aria-hidden="true" /> : <ChevronDown size={18} aria-hidden="true" />}
            </button>

            {showWidgets && (
              <div className="dashboard-widgets-grid">
                <GoalsWidget
                  goals={goals}
                  formatMoney={formatMoney}
                  onManage={() => onNavigate?.('goals')}
                />
                <PortfolioWidget
                  overview={investmentOverview}
                  formatMoney={formatMoney}
                  onManage={() => onNavigate?.('investments')}
                />
              </div>
            )}
          </section>

          <DashboardSmartWidgets
            transactions={transactions}
            categories={categories}
            budgets={budgets}
            goals={goals}
            upcomingBills={upcomingBills}
            selectedMonth={mesSelecionado}
            formatMoney={formatMoney}
            onNavigate={onNavigate}
          />
          <CashFlowProjectionCard projection={cashFlowProjection} formatMoney={formatMoney} />
        </>
      )}

      <TransactionFormModal
        key={isTransactionModalOpen ? 'open' : 'closed'}
        isOpen={isTransactionModalOpen}
        onClose={() => setIsTransactionModalOpen(false)}
        onSaved={handleTransactionSaved}
        onNavigateToCards={() => { setIsTransactionModalOpen(false); onNavigate?.('credit-card-invoices') }}
      />
    </div>
  )
}

export default Dashboard
