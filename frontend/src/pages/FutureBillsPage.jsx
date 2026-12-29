import { useEffect, useMemo, useRef, useState } from 'react'
import { CalendarDays, CalendarRange, Check, ChevronDown, Trash2 } from 'lucide-react'
import { dataService } from '../services/dataService'
import { useAsyncData } from '../hooks/useAsyncData'
import { useMonth } from '../context/monthState'
import { useValueVisibility, maskValue } from '../context/valueVisibility'
import { getFutureMonthsForecast } from '../services/futureBills'
import { shiftMonth } from '../services/dashboardSummary'
import {
  formatCurrency,
  getMonthName,
  getMonthShortName,
  parseMonthYear
} from '../utils/formatters'
import {
  ErrorState,
  Skeleton,
  Button,
  useFeedback
} from '../components/common'

const EMPTY_DATA = {
  transactions: [],
  bills: [],
  categories: [],
  creditCards: []
}

function formatMonthBarLabel(monthYear) {
  const { year, month } = parseMonthYear(monthYear)
  return `${getMonthShortName(month).toUpperCase()} ${String(year).slice(-2)}`
}

function formatMonthFullLabel(monthYear) {
  const { year, month } = parseMonthYear(monthYear)
  const name = getMonthName(month)
  return `${name.charAt(0).toUpperCase() + name.slice(1)} de ${year}`
}

function formatShortDayMonth(dateString) {
  const parts = String(dateString || '').split('-')
  if (parts.length !== 3) return dateString
  const monthNum = Number(parts[1])
  return `${parts[2]} ${getMonthShortName(monthNum).toUpperCase()}`
}

function FutureBillsPage({ onNavigate }) {
  const { confirm, notify } = useFeedback()
  const { month: mesSelecionado } = useMonth()
  const { hideValues } = useValueVisibility()
  const [selectedMonth, setSelectedMonth] = useState(mesSelecionado)
  const [isMonthPickerOpen, setIsMonthPickerOpen] = useState(false)
  const monthPickerRef = useRef(null)
  const monthTriggerRef = useRef(null)
  const monthOptionRefs = useRef([])
  const [sourceFilter, setSourceFilter] = useState('all')
  const [deletingId, setDeletingId] = useState(null)

  const { data, loading, error, reload } = useAsyncData(async ({ signal }) => {
    const endMonth = shiftMonth(mesSelecionado, 11)
    const [transactions, bills, categories, creditCards] = await Promise.all([
      dataService.transactions.getRange(shiftMonth(mesSelecionado, -1), endMonth, { signal }),
      dataService.recurringBills.getAll({ signal }),
      dataService.categories.getAll({ signal }),
      dataService.creditCards.getAll({ signal })
    ])
    return { transactions, bills, categories, creditCards }
  }, [mesSelecionado])

  const transactions = data?.transactions ?? EMPTY_DATA.transactions
  const bills = data?.bills ?? EMPTY_DATA.bills
  const categories = data?.categories ?? EMPTY_DATA.categories
  const creditCards = data?.creditCards ?? EMPTY_DATA.creditCards

  const forecast = useMemo(
    () => getFutureMonthsForecast(transactions, bills, categories, mesSelecionado, 12, creditCards),
    [transactions, bills, categories, mesSelecionado, creditCards]
  )
  const monthOptionsByYear = useMemo(() => {
    const groups = new Map()
    forecast.forEach((item, index) => {
      const { year } = parseMonthYear(item.month)
      if (!groups.has(year)) groups.set(year, [])
      groups.get(year).push({ item, index })
    })
    return [...groups.entries()]
  }, [forecast])

  const activeMonth = forecast.some(m => m.month === selectedMonth)
    ? selectedMonth
    : (forecast[0]?.month || mesSelecionado)

  useEffect(() => {
    if (!isMonthPickerOpen) return undefined

    const closeOnOutsidePointer = (event) => {
      if (!monthPickerRef.current?.contains(event.target)) setIsMonthPickerOpen(false)
    }
    const closeOnEscape = (event) => {
      if (event.key === 'Tab') {
        setIsMonthPickerOpen(false)
      } else if (event.key === 'Escape') {
        setIsMonthPickerOpen(false)
        monthTriggerRef.current?.focus()
      }
    }

    document.addEventListener('pointerdown', closeOnOutsidePointer)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsidePointer)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [isMonthPickerOpen])

  useEffect(() => {
    if (!isMonthPickerOpen) return
    const selectedIndex = Math.max(0, forecast.findIndex(item => item.month === activeMonth))
    monthOptionRefs.current[selectedIndex]?.focus()
  }, [activeMonth, forecast, isMonthPickerOpen])

  const focusMonthOption = (index) => {
    const lastIndex = forecast.length - 1
    const nextIndex = Math.max(0, Math.min(index, lastIndex))
    monthOptionRefs.current[nextIndex]?.focus()
  }

  const handleMonthOptionKeyDown = (event, index) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowRight') {
      event.preventDefault()
      focusMonthOption((index + 1) % forecast.length)
    } else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') {
      event.preventDefault()
      focusMonthOption((index - 1 + forecast.length) % forecast.length)
    } else if (event.key === 'Home') {
      event.preventDefault()
      focusMonthOption(0)
    } else if (event.key === 'End') {
      event.preventDefault()
      focusMonthOption(forecast.length - 1)
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      setSelectedMonth(forecast[index].month)
      setIsMonthPickerOpen(false)
      monthTriggerRef.current?.focus()
    }
  }

  const activeMonthData = useMemo(
    () => forecast.find(m => m.month === activeMonth) || { month: activeMonth, total: 0, scheduledTotal: 0, recurringTotal: 0, items: [] },
    [forecast, activeMonth]
  )

  const filteredItems = useMemo(() => {
    if (sourceFilter === 'all') return activeMonthData.items
    return activeMonthData.items.filter(item => item.source === sourceFilter)
  }, [activeMonthData.items, sourceFilter])

  const maxTotal = useMemo(
    () => Math.max(1, ...forecast.flatMap(m => [Number(m.total) || 0, Number(m.incomeTotal) || 0])),
    [forecast]
  )

  const formatMoney = (value) => maskValue(formatCurrency(Number(value) || 0), hideValues)

  const handleDeleteItem = async (item) => {
    if (item.source !== 'scheduled' || deletingId) return
    setDeletingId(item.id)
    try {
      await dataService.transactions.delete(item.id)
      notify('Lançamento excluído.', { tone: 'info' })
      reload()
    } finally {
      setDeletingId(null)
    }
  }

  const getSeriesMatches = (item) => {
    const match = /^(.*)\s\(\d+\/(\d+)\)$/.exec(String(item.description || ''))
    if (!match) return []
    const [, baseDesc, totalStr] = match
    const seriesRe = new RegExp(`^${baseDesc.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s\\(\\d+/${totalStr}\\)$`)
    return transactions.filter(tx =>
      tx?.type === 'expense' &&
      (tx.categoryId || null) === (item.categoryId || null) &&
      seriesRe.test(String(tx.description || ''))
    )
  }

  const handleDeleteSeries = async (item) => {
    const matches = getSeriesMatches(item)
    if (matches.length <= 1 || deletingId) return

    const ok = await confirm({
      title: 'Excluir todas as parcelas',
      message: `Deseja excluir todas as ${matches.length} parcelas desta compra?`,
      confirmLabel: 'Excluir tudo',
      cancelLabel: 'Cancelar',
      variant: 'danger'
    })
    if (!ok) return

    setDeletingId(item.id)
    try {
      for (const tx of matches) {
        await dataService.transactions.delete(tx.id)
      }
      notify(`${matches.length} parcelas excluídas.`, { tone: 'info' })
      reload()
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <div className="page-container future-bills-page">
      <div className="future-nubank-shell">
        <div className="future-nubank-topbar">
              <div>
                <h1 className="page-header-title">Contas futuras</h1>
                <p className="page-header-subtitle future-nubank-subtitle">Veja quanto já está previsto para os próximos meses.</p>
              </div>
          <div className="future-month-picker" ref={monthPickerRef}>
            <button
              ref={monthTriggerRef}
              type="button"
              className="future-nubank-month-pill"
              aria-label={`Mês da previsão: ${formatMonthFullLabel(activeMonth)}`}
              aria-haspopup="listbox"
              aria-expanded={isMonthPickerOpen}
              aria-controls="future-month-options"
              onClick={() => setIsMonthPickerOpen(open => !open)}
              onKeyDown={event => {
                if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                  event.preventDefault()
                  setIsMonthPickerOpen(true)
                }
              }}
            >
              <CalendarDays size={16} aria-hidden="true" />
              <span>{formatMonthFullLabel(activeMonth)}</span>
              <ChevronDown size={16} aria-hidden="true" />
            </button>
            {isMonthPickerOpen && (
              <div className="future-month-menu">
                <div className="future-month-menu-heading">
                  <CalendarRange size={16} aria-hidden="true" />
                  <span>Selecione um mês</span>
                </div>
                <div
                  id="future-month-options"
                  className="future-month-options"
                  role="listbox"
                  aria-label="Selecionar mês da previsão"
                >
                  {monthOptionsByYear.map(([year, months]) => (
                    <div key={year} className="future-month-year-group" role="group" aria-label={String(year)}>
                      <span className="future-month-year-label" aria-hidden="true">{year}</span>
                      {months.map(({ item, index }) => {
                        const selected = item.month === activeMonth
                        return (
                          <button
                            key={item.month}
                            ref={element => { monthOptionRefs.current[index] = element }}
                            type="button"
                            role="option"
                            aria-selected={selected}
                            tabIndex={-1}
                            className={`future-month-option ${selected ? 'is-selected' : ''}`}
                            onKeyDown={event => handleMonthOptionKeyDown(event, index)}
                            onClick={() => {
                              setSelectedMonth(item.month)
                              setIsMonthPickerOpen(false)
                              monthTriggerRef.current?.focus()
                            }}
                          >
                            <span>{formatMonthFullLabel(item.month)}</span>
                            {selected && <Check size={15} aria-hidden="true" />}
                          </button>
                        )
                      })}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {loading ? (
          <Skeleton height={260} />
        ) : error ? (
          <ErrorState
            title="Não foi possível carregar as contas futuras"
            description={error.message}
            onRetry={reload}
          />
        ) : (
          <>
            {forecast.some(item => Number(item.total) > 0 || Number(item.incomeTotal) > 0) ? <>
              <div className="future-chart-legend" aria-label="Legenda da previsão">
                <span><i className="is-expense" aria-hidden="true" />Despesas</span>
                <span><i className="is-income" aria-hidden="true" />Receitas</span>
              </div>
              <div className="future-bars" role="tablist" aria-label="Meses previstos">
              {forecast.map((item) => {
                const total = Number(item.total) || 0
                const incomeTotal = Number(item.incomeTotal) || 0
                const expenseHeight = total > 0 ? Math.max((total / maxTotal) * 100, 3) : 0
                const incomeHeight = incomeTotal > 0 ? Math.max((incomeTotal / maxTotal) * 100, 3) : 0
                const isActive = item.month === activeMonth

                return (
                  <button
                    key={item.month}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    className={`future-bar-item ${isActive ? 'is-active' : ''}`}
                    onClick={() => setSelectedMonth(item.month)}
                    aria-label={`${formatMonthFullLabel(item.month)}: despesas ${formatMoney(total)}, receitas ${formatMoney(incomeTotal)}`}
                  >
                    <span className="future-bar-value">
                      {total > 0 ? formatMoney(total) : incomeTotal > 0 ? `+${formatMoney(incomeTotal)}` : '—'}
                    </span>
                    <div className="future-bar-track" aria-hidden="true">
                      <div
                        className={`future-bar-fill is-expense ${total === 0 && incomeTotal === 0 ? 'is-empty' : ''}`}
                        style={{ height: total > 0 ? `${expenseHeight}%` : '0%' }}
                      />
                      <div
                        className={`future-bar-fill is-income ${total === 0 && incomeTotal === 0 ? 'is-empty' : ''}`}
                        style={{ height: `${incomeHeight}%` }}
                      />
                    </div>
                    <span className="future-bar-label">{formatMonthBarLabel(item.month)}</span>
                  </button>
                )
              })}
              </div>
            </> : <div className="future-no-forecast">
              <CalendarRange size={19} aria-hidden="true" />
              <span>Ainda não há movimentações futuras. Elas aparecem aqui quando você agenda uma receita ou despesa, ou cadastra uma conta recorrente.</span>
              <Button size="sm" variant="secondary" onClick={() => onNavigate?.('transactions')}>Adicionar movimentação</Button>
            </div>}

            <div className="future-hero-summary">
              <span className="future-hero-kicker">
                {activeMonthData.total > 0 ? 'Despesas previstas' : activeMonthData.incomeTotal > 0 ? 'Receitas previstas' : 'Movimentações previstas'}
              </span>
              <strong className="future-hero-total">
                {formatMoney(activeMonthData.total > 0 ? activeMonthData.total : activeMonthData.incomeTotal)}
              </strong>
              <span className="future-hero-meta">
                {formatMonthFullLabel(activeMonth)} · {activeMonthData.items.length} {activeMonthData.items.length === 1 ? 'lançamento' : 'lançamentos'}
                {activeMonthData.incomeTotal > 0 && activeMonthData.total > 0 && (
                  <>
                    {' · '}Receitas: {formatMoney(activeMonthData.incomeTotal)}
                    {' · '}Saldo previsto:{' '}
                    <strong style={{ color: activeMonthData.projectedBalance >= 0 ? 'var(--color-success)' : 'var(--color-danger)' }}>
                      {formatMoney(activeMonthData.projectedBalance)}
                    </strong>
                  </>
                )}
                {activeMonthData.incomeTotal > 0 && activeMonthData.total === 0 && (
                  <>
                    {' · '}Saldo previsto:{' '}
                    <strong style={{ color: 'var(--color-success)' }}>
                      {formatMoney(activeMonthData.projectedBalance)}
                    </strong>
                  </>
                )}
              </span>
            </div>

            <hr className="future-divider" />

            <div className="future-filter-pills" role="group" aria-label="Filtrar movimentações previstas">
              <button
                type="button"
                className={`future-filter-pill ${sourceFilter === 'all' ? 'is-active' : ''}`}
                onClick={() => setSourceFilter('all')}
              >
                Tudo
              </button>
              <button
                type="button"
                className={`future-filter-pill ${sourceFilter === 'scheduled' ? 'is-active' : ''}`}
                onClick={() => setSourceFilter('scheduled')}
              >
                Parcelamentos / Agendadas
              </button>
              <button
                type="button"
                className={`future-filter-pill ${sourceFilter === 'recurring' ? 'is-active' : ''}`}
                onClick={() => setSourceFilter('recurring')}
              >
                Recorrentes
              </button>
              <button type="button" className={`future-filter-pill ${sourceFilter === 'credit-card' ? 'is-active' : ''}`} onClick={() => setSourceFilter('credit-card')}>
                Faturas de cartão
              </button>
              <button type="button" className={`future-filter-pill ${sourceFilter === 'income' ? 'is-active' : ''}`} onClick={() => setSourceFilter('income')}>
                Receitas
              </button>
            </div>

            {filteredItems.length === 0 ? (
              <div className="empty-state future-empty-state">
                <div className="empty-state-icon" aria-hidden="true">
                  <CalendarRange size={28} strokeWidth={1.5} />
                </div>
                <h3 className="empty-state-title">
                  {sourceFilter === 'income'
                    ? 'Nenhuma receita prevista neste mês'
                    : sourceFilter === 'all'
                      ? 'Sem movimentações previstas neste mês'
                      : 'Nenhuma movimentação deste tipo neste mês'}
                </h3>
                <p className="empty-state-description">
                  {sourceFilter === 'all'
                    ? 'Clique em outro mês nas barras acima ou agende uma receita, despesa ou conta recorrente.'
                    : 'Escolha “Tudo” para ver as outras movimentações previstas deste mês.'}
                </p>
              </div>
            ) : (
              <ul className="future-items-list">
                    {filteredItems.map((item) => (
                  <li key={item.id} className={`future-item-row ${item.source === 'income' ? 'is-income' : ''}`}>
                    <span className="future-item-date">{formatShortDayMonth(item.date)}</span>
                    <div className="future-item-main">
                      <span className="future-item-title">{item.description}</span>
                      <span className="future-item-sub">{item.categoryName}</span>
                    </div>
                    <span className="future-item-amount">{item.source === 'income' ? '+' : ''}{formatMoney(item.amount)}</span>
                    {item.source === 'scheduled' && (
                      <div className="future-item-actions">
                        {getSeriesMatches(item).length > 1 && (
                          <button
                            type="button"
                            className="future-item-delete-series"
                            onClick={() => handleDeleteSeries(item)}
                            disabled={deletingId === item.id}
                            title="Excluir todas as parcelas"
                          >
                            Excluir todas
                          </button>
                        )}
                        <button
                          type="button"
                          className="future-item-delete"
                          onClick={() => handleDeleteItem(item)}
                          disabled={deletingId === item.id}
                          aria-label={`Excluir ${item.description}`}
                          title="Excluir apenas este mês"
                        >
                          <Trash2 size={15} aria-hidden="true" />
                        </button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </div>
  )
}

export default FutureBillsPage
