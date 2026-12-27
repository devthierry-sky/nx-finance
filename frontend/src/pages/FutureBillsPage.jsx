import { useMemo, useState } from 'react'
import { CalendarRange, Trash2 } from 'lucide-react'
import { dataService } from '../services/dataService'
import { useAsyncData } from '../hooks/useAsyncData'
import { useMonth } from '../context/monthState'
import { useValueVisibility, maskValue } from '../context/valueVisibility'
import { getFutureMonthsForecast } from '../services/futureBills'
import {
  formatCurrency,
  getMonthName,
  getMonthShortName,
  parseMonthYear
} from '../utils/formatters'
import {
  ErrorState,
  Skeleton,
  useFeedback
} from '../components/common'

const EMPTY_DATA = {
  transactions: [],
  bills: [],
  categories: []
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

function FutureBillsPage() {
  const { confirm, notify } = useFeedback()
  const { month: mesSelecionado } = useMonth()
  const { hideValues } = useValueVisibility()
  const [selectedMonth, setSelectedMonth] = useState(mesSelecionado)
  const [sourceFilter, setSourceFilter] = useState('all')
  const [deletingId, setDeletingId] = useState(null)

  const { data, loading, error, reload } = useAsyncData(async ({ signal }) => {
    const [transactions, bills, categories] = await Promise.all([
      dataService.transactions.getAll({ signal }),
      dataService.recurringBills.getAll({ signal }),
      dataService.categories.getAll({ signal })
    ])
    return { transactions, bills, categories }
  }, [])

  const transactions = data?.transactions ?? EMPTY_DATA.transactions
  const bills = data?.bills ?? EMPTY_DATA.bills
  const categories = data?.categories ?? EMPTY_DATA.categories

  const forecast = useMemo(
    () => getFutureMonthsForecast(transactions, bills, categories, mesSelecionado, 12),
    [transactions, bills, categories, mesSelecionado]
  )

  const activeMonth = forecast.some(m => m.month === selectedMonth)
    ? selectedMonth
    : (forecast[0]?.month || mesSelecionado)

  const activeMonthData = useMemo(
    () => forecast.find(m => m.month === activeMonth) || { month: activeMonth, total: 0, scheduledTotal: 0, recurringTotal: 0, items: [] },
    [forecast, activeMonth]
  )

  const filteredItems = useMemo(() => {
    if (sourceFilter === 'all') return activeMonthData.items
    return activeMonthData.items.filter(item => item.source === sourceFilter)
  }, [activeMonthData.items, sourceFilter])

  const maxTotal = useMemo(
    () => Math.max(1, ...forecast.map(m => Number(m.total) || 0)),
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
    <div className="page-container">
      <div className="future-nubank-shell">
        <div className="future-nubank-topbar">
          <h1 className="future-nubank-title">Contas Futuras</h1>
          <select
            className="future-nubank-month-pill"
            value={activeMonth}
            onChange={(event) => setSelectedMonth(event.target.value)}
            aria-label="Selecionar mês da previsão"
          >
            {forecast.map(item => (
              <option key={item.month} value={item.month}>
                {formatMonthFullLabel(item.month)}
              </option>
            ))}
          </select>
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
            <div className="future-bars" role="tablist" aria-label="Meses previstos">
              {forecast.map((item) => {
                const total = Number(item.total) || 0
                const heightPercent = total > 0 ? Math.max((total / maxTotal) * 100, 14) : 6
                const isActive = item.month === activeMonth

                return (
                  <button
                    key={item.month}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    className={`future-bar-item ${isActive ? 'is-active' : ''}`}
                    onClick={() => setSelectedMonth(item.month)}
                  >
                    <span className="future-bar-value">
                      {total > 0 ? formatMoney(total) : '—'}
                    </span>
                    <div className="future-bar-track" aria-hidden="true">
                      <div
                        className={`future-bar-fill ${total === 0 ? 'is-empty' : ''}`}
                        style={{ height: `${heightPercent}%` }}
                      />
                    </div>
                    <span className="future-bar-label">{formatMonthBarLabel(item.month)}</span>
                  </button>
                )
              })}
            </div>

            <div className="future-hero-summary">
              <span className="future-hero-kicker">Gastos futuros</span>
              <strong className="future-hero-total">{formatMoney(activeMonthData.total)}</strong>
              <span className="future-hero-meta">
                {formatMonthFullLabel(activeMonth)} · {activeMonthData.items.length} {activeMonthData.items.length === 1 ? 'lançamento' : 'lançamentos'}
                {activeMonthData.incomeTotal > 0 && (
                  <>
                    {' · '}Receitas: {formatMoney(activeMonthData.incomeTotal)}
                    {' · '}Saldo previsto:{' '}
                    <strong style={{ color: activeMonthData.projectedBalance >= 0 ? 'var(--color-success)' : 'var(--color-danger)' }}>
                      {formatMoney(activeMonthData.projectedBalance)}
                    </strong>
                  </>
                )}
              </span>
            </div>

            <hr className="future-divider" />

            <div className="future-filter-pills" role="group" aria-label="Filtrar origem dos gastos">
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
            </div>

            {filteredItems.length === 0 ? (
              <div className="empty-state">
                <div className="empty-state-icon" aria-hidden="true">
                  <CalendarRange size={28} strokeWidth={1.5} />
                </div>
                <h3 className="empty-state-title">Sem lançamentos neste mês</h3>
                <p className="empty-state-description">
                  Clique em outro mês nas barras acima ou cadastre uma movimentação com data final.
                </p>
              </div>
            ) : (
              <ul className="future-items-list">
                {filteredItems.map((item) => (
                  <li key={item.id} className="future-item-row">
                    <span className="future-item-date">{formatShortDayMonth(item.date)}</span>
                    <div className="future-item-main">
                      <span className="future-item-title">{item.description}</span>
                      <span className="future-item-sub">{item.categoryName}</span>
                    </div>
                    <span className="future-item-amount">{formatMoney(item.amount)}</span>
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
