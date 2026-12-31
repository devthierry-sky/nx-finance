

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowDownCircle,
  CalendarDays,
  Landmark,
  Plus,
  RefreshCw,
  TrendingUp,
  Wallet
} from 'lucide-react'
import { dataService } from '../../services/dataService'
import InvestmentsSmartTools from '../../components/investments/InvestmentsSmartTools'
import { formatCurrency, formatDate, formatMonthYear } from '../../utils/formatters'
import {
  Button,
  Card,
  CardContent,
  Badge,
  Input,
  Textarea,
  Select,
  Modal,
  useFeedback,
  CardsSkeleton,
  ErrorState
} from '../../components/common'
import { useValueVisibility, maskValue } from '../../context/valueVisibility'
import { DonutChart, MonthlyContributionsChart } from '../../components/investments/InvestmentCharts'
import { useAsyncData } from '../../hooks/useAsyncData'
import { usePersistentState } from '../../hooks/usePersistentState'
import { computeOperationPreview } from '../../services/investmentForms'
import '../../App.css'

const TABS = [
  { id: 'summary', label: 'Resumo' },
  { id: 'portfolio', label: 'Carteira' },
  { id: 'movements', label: 'Movimentações' }
]

const ASSET_TYPES = [
  'Renda Fixa',
  'Renda Variável',
  'Fundos',
  'Cripto',
  'Outros investimentos'
]

const FIXED_INCOME_TYPES = [
  { value: 'CDB', label: 'CDB' },
  { value: 'LCI', label: 'LCI' },
  { value: 'LCA', label: 'LCA' },
  { value: 'Tesouro Direto', label: 'Tesouro Direto' },
  { value: 'Outro', label: 'Outro' }
]

const INDEXERS = [
  { value: 'CDI', label: 'CDI' },
  { value: 'IPCA', label: 'IPCA' },
  { value: 'Prefixado', label: 'Prefixado' },
  { value: 'Híbrido', label: 'Híbrido' }
]

const REMUNERATIONS = [
  { value: 'Pós-fixado', label: 'Pós-fixado' },
  { value: 'Prefixado', label: 'Prefixado' },
  { value: 'Híbrido', label: 'Híbrido' }
]

const CLASS_COLORS = {
  'Ações': '#1f6feb',
  'FIIs': '#3fb950',
  'Renda fixa': '#d29922',
  'ETFs': '#a371f7',
  'Criptomoedas': '#f85149',
  'Outros': '#8b949e'
}

const OPERATION_KIND = {
  buy: 'aporte',
  contribution: 'aporte',
  sell: 'retirada',
  redemption: 'retirada',
  initial_position: 'initial'
}

const KIND_LABELS = {
  aporte: 'Aporte',
  retirada: 'Retirada',
  initial: 'Posição inicial'
}

const EMPTY_POSITIONS = []
const EMPTY_OPERATIONS = []

function handleTabKeyDown(event) {
  if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(event.key)) return
  const tabs = [...event.currentTarget.querySelectorAll('[role=tab]:not(:disabled)')]
  const current = tabs.indexOf(event.target)
  const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (current + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length
  event.preventDefault()
  tabs[next]?.focus()
  tabs[next]?.click()
}

function getTodayString() {
  const today = new Date()
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
}

const emptyAssetForm = () => ({
  name: '',
  type: 'Renda Variável',
  institution: '',
  ticker: '',
  cdiPercent: '',
  rate: '',
  fixedIncomeType: '',
  indexer: '',
  remuneration: '',
  liquidity: '',
  maturityDate: '',
  notes: ''
})

const emptyMovementForm = () => ({
  investmentId: '',
  date: getTodayString(),
  quantity: '',
  unitPrice: '',
  amount: '',
  notes: ''
})

function MetricCard({ icon: Icon, label, value, hint, tone = '', masked = false }) {
  const { hideValues } = useValueVisibility()

  return (
    <Card className={`investment-summary-card ${tone}`.trim()}>
      <CardContent>
        <div className="investment-summary-head">
          <span className="investment-summary-icon" aria-hidden="true">
            <Icon size={18} strokeWidth={2} />
          </span>
          <span>{label}</span>
        </div>
        <p className="investment-summary-value">
          {masked ? maskValue(String(value), hideValues) : value}
        </p>
        {hint && <p className="investment-summary-hint">{hint}</p>}
      </CardContent>
    </Card>
  )
}

function EmptyState({ title, description, action }) {
  return (
    <Card className="empty-state">
      <div className="empty-state-icon" aria-hidden="true">
        <Landmark size={28} strokeWidth={1.5} />
      </div>
      <h3 className="empty-state-title">{title}</h3>
      <p className="empty-state-description">{description}</p>
      {action}
    </Card>
  )
}

function Investments() {
  const { notify, confirm } = useFeedback()
  const [activeTab, setActiveTab] = usePersistentState('investments:tab', 'summary')

  const { data, loading, error, reload } = useAsyncData(async ({ signal }) => {
    const [overview, operations] = await Promise.all([
      dataService.investments.getOverview({ signal }),
      dataService.investmentTransactions.getAll({ signal })
    ])
    return { overview, operations }
  }, [])

  const overview = data?.overview
  const summary = overview?.summary ?? {}
  const positions = overview?.positions ?? EMPTY_POSITIONS
  const distribution = overview?.distribution ?? EMPTY_POSITIONS
  const evolution = overview?.evolution ?? EMPTY_POSITIONS
  const warnings = overview?.warnings ?? EMPTY_POSITIONS
  const operations = data?.operations ?? EMPTY_OPERATIONS

  const [portfolioFilter, setPortfolioFilter] = usePersistentState('investments:classFilter', 'all')
  const [movementFilter, setMovementFilter] = usePersistentState('investments:movementFilter', { investmentId: 'all', kind: 'all' })
  const [evolutionPeriod, setEvolutionPeriod] = usePersistentState('investments:evolutionPeriod', 12)

  const [assetModal, setAssetModal] = useState(null)
  const [assetForm, setAssetForm] = useState(emptyAssetForm)
  const [assetErrors, setAssetErrors] = useState({})
  const [assetFormError, setAssetFormError] = useState('')
  const [isSavingAsset, setIsSavingAsset] = useState(false)

  const [movementModal, setMovementModal] = useState(null)
  const [movementForm, setMovementForm] = useState(emptyMovementForm)
  const [movementErrors, setMovementErrors] = useState({})
  const [isSavingMovement, setIsSavingMovement] = useState(false)

  const [valueModal, setValueModal] = useState(null)
  const [valueInput, setValueInput] = useState('')
  const [valueError, setValueError] = useState('')
  const [isSavingValue, setIsSavingValue] = useState(false)

  const [isRefreshingQuotes, setIsRefreshingQuotes] = useState(false)

  const filteredPositions = useMemo(() => (
    portfolioFilter === 'all'
      ? positions
      : positions.filter(position => position.assetClass === portfolioFilter)
  ), [positions, portfolioFilter])

  const filteredOperations = useMemo(() => operations.filter(operation =>
    (movementFilter.investmentId === 'all' || operation.investmentId === movementFilter.investmentId) &&
    (movementFilter.kind === 'all' || OPERATION_KIND[operation.type] === movementFilter.kind)
  ), [operations, movementFilter])

  const distributionData = useMemo(() => distribution.map(item => ({
    label: item.assetClass,
    value: item.value,
    color: CLASS_COLORS[item.assetClass] || CLASS_COLORS.Outros
  })), [distribution])

  const evolutionData = useMemo(() => {
    const sliced = evolutionPeriod === 'all' ? evolution : evolution.slice(-evolutionPeriod)
    return sliced.map(item => ({
      month: item.month,
      label: formatMonthYear(item.month).replace(' de ', '/'),
      cumulative: item.value,
      invested: item.invested,
      contribution: Math.max(0, Number(item.contribution) || 0)
    }))
  }, [evolution, evolutionPeriod])

  const hasEstimatedEvolution = evolution.some(item => item.estimatedValue)
  const currentMonthLabel = overview?.currentMonth
    ? formatMonthYear(overview.currentMonth)
    : ''

  const getAssetName = investmentId =>
    positions.find(position => position.id === investmentId)?.name ||
    operations.find(operation => operation.investmentId === investmentId)?.investment?.name ||
    'Ativo'

  const refreshQuotes = useCallback(async ({ force = true, silent = false } = {}) => {
    if (isRefreshingQuotes) return
    setIsRefreshingQuotes(true)
    try {
      const result = await dataService.marketData.refreshQuotes(force)
      const failed = result.failed?.length ?? 0
      if (!silent) {
        notify(
          `${result.updated?.length ?? 0} cotação(ões) atualizada(s)${failed > 0 ? `; ${failed} falha(s)` : ''}. Rentabilidade recalculada.`,
          { tone: failed > 0 ? 'warning' : 'success' }
        )
      }
      for (const failure of (result.failed ?? []).slice(0, 3)) {
        notify(`${failure.ticker}: ${failure.message}`, { tone: 'error' })
      }
      reload()
    } catch (refreshError) {
      notify(refreshError?.message || 'Não foi possível atualizar as cotações.', { tone: 'error' })
    } finally {
      setIsRefreshingQuotes(false)
    }
  }, [isRefreshingQuotes, notify, reload])

  // Cotações automáticas: ao abrir a página, atualiza em segundo plano
  // (sem forçar) quando há ticker sem cotação recente ou renda fixa
  // (que depende dos benchmarks CDI/IPCA recém-atualizados no backend).
  const autoRefreshAttempted = useRef(false)
  useEffect(() => {
    if (autoRefreshAttempted.current || !data) return
    const staleBefore = Date.now() - 30 * 60 * 1000
    const needsRefresh = positions.some(position => {
      if (position.assetClass === 'Renda fixa') return true
      if (!position.ticker) return false
      if (!position.lastQuoteAt) return true
      const quotedAt = new Date(position.lastQuoteAt).getTime()
      return Number.isNaN(quotedAt) || quotedAt < staleBefore
    })
    if (!needsRefresh) {
      autoRefreshAttempted.current = true
      return
    }
    const timer = window.setTimeout(() => {
      autoRefreshAttempted.current = true
      void refreshQuotes({ force: false, silent: true })
    }, 0)
    return () => window.clearTimeout(timer)
  }, [data, positions, refreshQuotes])

  useEffect(() => {
    const handleCommand = (event) => {
      if (event.detail?.id === 'refresh-quotes') refreshQuotes()
    }
    window.addEventListener('monevo:command', handleCommand)
    return () => window.removeEventListener('monevo:command', handleCommand)
  }, [refreshQuotes])

  const openAssetModal = (asset = null) => {
    setAssetModal({ editing: asset })
    setAssetForm(asset
      ? {
          name: asset.name || '',
          type: asset.type || 'Renda Variável',
          institution: asset.institution || '',
          ticker: asset.ticker || '',
          cdiPercent: asset.cdiPercent === null || asset.cdiPercent === undefined
            ? ''
            : String(Number((asset.cdiPercent * 100).toFixed(6))),
          rate: asset.rate === null || asset.rate === undefined ? '' : String(asset.rate),
          fixedIncomeType: asset.fixedIncomeType || '',
          indexer: asset.indexer || '',
          remuneration: asset.remuneration || '',
          liquidity: asset.liquidity || '',
          maturityDate: asset.maturityDate || '',
          notes: asset.notes || ''
        }
      : emptyAssetForm())
    setAssetErrors({})
    setAssetFormError('')
  }

  const saveAsset = async (event) => {
    event.preventDefault()
    if (isSavingAsset) return

    const isFixedIncome = assetForm.type === 'Renda Fixa'
    const errors = {}
    if (!assetForm.name.trim()) errors.name = 'Informe o nome do ativo.'
    if (!assetForm.type) errors.type = 'Selecione a classe.'
    if (isFixedIncome && assetForm.cdiPercent !== '' &&
      (Number(assetForm.cdiPercent) < 0 || Number(assetForm.cdiPercent) > 200)) {
      errors.cdiPercent = 'Informe um percentual entre 0 e 200% do CDI.'
    }
    setAssetErrors(errors)
    if (Object.keys(errors).length > 0) return

    const payload = {
      name: assetForm.name.trim(),
      type: assetForm.type,
      institution: assetForm.institution.trim(),
      ticker: isFixedIncome ? null : assetForm.ticker.trim().toUpperCase() || null,
      cdiPercent: isFixedIncome && assetForm.cdiPercent !== ''
        ? Number(assetForm.cdiPercent) / 100
        : null,
      rate: isFixedIncome && assetForm.rate !== '' ? Number(assetForm.rate) : null,
      fixedIncomeType: isFixedIncome ? assetForm.fixedIncomeType || null : null,
      indexer: isFixedIncome ? assetForm.indexer || null : null,
      remuneration: isFixedIncome ? assetForm.remuneration || null : null,
      liquidity: isFixedIncome ? assetForm.liquidity || null : null,
      maturityDate: isFixedIncome && assetForm.maturityDate ? assetForm.maturityDate : null,
      notes: assetForm.notes.trim() || null
    }

    setIsSavingAsset(true)
    setAssetFormError('')
    try {
      if (assetModal.editing) {
        await dataService.investments.update(assetModal.editing.id, payload)
        notify('Investimento atualizado.')
      } else {
        await dataService.investments.create(payload)
        notify('Investimento criado. Registre um aporte ou uma posição inicial.')
      }
      setAssetModal(null)
      reload()
    } catch (saveError) {
      setAssetFormError(saveError?.message || 'Não foi possível salvar o investimento.')
      notify(saveError?.message || 'Não foi possível salvar o investimento.', { tone: 'error' })
    } finally {
      setIsSavingAsset(false)
    }
  }

  const deleteAsset = async (asset) => {
    const confirmed = await confirm({
      title: 'Excluir investimento?',
      message: `"${asset.name}" e seu histórico de operações serão removidos.`,
      warning: 'Esta ação não pode ser desfeita. As movimentações genéricas vinculadas permanecem no histórico.',
      confirmText: 'Excluir investimento',
      variant: 'danger'
    })
    if (!confirmed) return

    try {
      await dataService.investments.delete(asset.id)
      notify('Investimento excluído.')
      reload()
    } catch (deleteError) {
      notify(deleteError?.message || 'Não foi possível excluir o investimento.', { tone: 'error' })
    }
  }

  const openMovementModal = (kind, editing = null, assetId = '') => {
    setMovementModal({ kind, editing })
    setMovementForm(editing
      ? {
          investmentId: editing.investmentId,
          date: editing.date,
          quantity: editing.quantity === null ? '' : String(editing.quantity),
          unitPrice: editing.unitPrice === null ? '' : String(editing.unitPrice),
          amount: String(editing.netAmount),
          notes: editing.notes || ''
        }
      : {
          ...emptyMovementForm(),
          investmentId: assetId || positions[0]?.id || ''
        })
    setMovementErrors({})
  }

  const saveMovement = async (event) => {
    event.preventDefault()
    if (isSavingMovement) return

    const asset = positions.find(position => position.id === movementForm.investmentId)
    const isFixedIncome = asset?.assetClass === 'Renda fixa'
    const kind = movementModal.kind
    const errors = {}

    if (!asset) errors.investmentId = 'Selecione o investimento.'
    if (!movementForm.date) errors.date = 'Informe a data.'

    if (kind === 'initial') {
      const hasQuantity = Number(movementForm.quantity) > 0 && Number(movementForm.unitPrice) > 0
      const hasAmount = Number(movementForm.amount) > 0
      if (!hasQuantity && !hasAmount) {
        errors.amount = 'Informe quantidade e preço médio ou o valor total de custo.'
      }
    } else if (isFixedIncome) {
      if (!(Number(movementForm.amount) > 0)) errors.amount = 'Informe o valor.'
    } else {
      if (!(Number(movementForm.quantity) > 0)) errors.quantity = 'Informe a quantidade.'
      if (!(Number(movementForm.unitPrice) > 0)) errors.unitPrice = 'Informe o preço unitário.'
      if (kind === 'retirada' && asset && Number(movementForm.quantity) > Number(asset.quantity) + 1e-8) {
        errors.quantity = `Quantidade acima da posição disponível (${asset.quantity}).`
      }
    }

    setMovementErrors(errors)
    if (Object.keys(errors).length > 0) return

    const type = kind === 'initial'
      ? 'initial_position'
      : kind === 'retirada'
        ? (isFixedIncome ? 'redemption' : 'sell')
        : (isFixedIncome ? 'contribution' : 'buy')

    const payload = {
      type,
      date: movementForm.date,
      quantity: !isFixedIncome && movementForm.quantity !== '' ? Number(movementForm.quantity) : null,
      unitPrice: !isFixedIncome && movementForm.unitPrice !== '' ? Number(movementForm.unitPrice) : null,
      amount: (isFixedIncome || kind === 'initial') && movementForm.amount !== ''
        ? Number(movementForm.amount)
        : null,
      fees: 0,
      notes: movementForm.notes.trim() || null
    }

    setIsSavingMovement(true)
    try {
      if (movementModal.editing) {
        await dataService.investmentTransactions.update(
          movementForm.investmentId,
          movementModal.editing.id,
          payload
        )
        notify('Movimentação atualizada. Os totais foram recalculados.')
      } else {
        await dataService.investmentTransactions.create(movementForm.investmentId, payload)
        notify('Movimentação registrada.')
      }
      setMovementModal(null)
      reload()
    } catch (saveError) {
      notify(saveError?.message || 'Não foi possível salvar a movimentação.', { tone: 'error' })
    } finally {
      setIsSavingMovement(false)
    }
  }

  const deleteMovement = async (operation) => {
    const confirmed = await confirm({
      title: 'Excluir movimentação?',
      message: 'A movimentação será removida e os totais recalculados.',
      warning: 'Esta ação não pode ser desfeita.',
      confirmText: 'Excluir movimentação',
      variant: 'danger'
    })
    if (!confirmed) return

    try {
      await dataService.investmentTransactions.delete(operation.investmentId, operation.id)
      notify('Movimentação excluída.')
      reload()
    } catch (deleteError) {
      notify(deleteError?.message || 'Não foi possível excluir a movimentação.', { tone: 'error' })
    }
  }

  const openValueModal = (asset) => {
    setValueModal({ asset })
    setValueInput(asset.currentPrice === null || asset.currentPrice === undefined
      ? ''
      : String(asset.currentPrice))
    setValueError('')
  }

  const saveValue = async (event) => {
    event.preventDefault()
    if (isSavingValue) return

    const numericValue = Number(valueInput)
    if (!valueInput || !Number.isFinite(numericValue) || numericValue < 0) {
      setValueError('Informe um valor válido.')
      return
    }

    setIsSavingValue(true)
    try {
      await dataService.investments.update(valueModal.asset.id, { currentPrice: numericValue })
      notify('Valor atual atualizado.')
      setValueModal(null)
      reload()
    } catch (saveError) {
      setValueError(saveError?.message || 'Não foi possível atualizar o valor.')
    } finally {
      setIsSavingValue(false)
    }
  }

  return (
    <div className="page-container">
      <header className="page-header">
        <div className="page-header-content">
          <h1 className="page-header-title">Investimentos</h1>
          <p className="page-header-subtitle">
            Carteira, aportes e retiradas em um só lugar
          </p>
        </div>
        <div className="page-header-actions">
          <Button variant="secondary" onClick={() => refreshQuotes({ force: true })} disabled={isRefreshingQuotes}>
            <RefreshCw size={16} strokeWidth={2} aria-hidden="true" className={isRefreshingQuotes ? 'btn-spinner' : ''} />
            {isRefreshingQuotes ? 'Atualizando...' : 'Atualizar cotações'}
          </Button>
          <Button variant="primary" onClick={() => openAssetModal()}>
            <Plus size={16} strokeWidth={2} aria-hidden="true" />
            Novo investimento
          </Button>
        </div>
      </header>

      {error && <ErrorState message={error.message} onRetry={reload} />}

      <div className="tabs" role="tablist" aria-label="Seções de investimentos" onKeyDown={handleTabKeyDown} style={{ marginBottom: '16px' }}>
        {TABS.map(tab => (
          <button
            key={tab.id}
            id={`investments-tab-${tab.id}`}
            aria-controls="investments-panel"
            role="tab"
            aria-selected={activeTab === tab.id}
            tabIndex={activeTab === tab.id ? 0 : -1}
            className={`tab ${activeTab === tab.id ? 'active' : ''}`}
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div id="investments-panel" role="tabpanel" aria-labelledby={`investments-tab-${activeTab}`} tabIndex={0}>
      {loading && !data ? (
        <CardsSkeleton count={4} />
      ) : (
        <>
          {activeTab === 'summary' && (
            <section className="section">
              <div className="investment-summary-grid" aria-label="Indicadores de investimentos">
                <MetricCard
                  icon={Wallet}
                  label="Patrimônio atual"
                  value={formatCurrency(summary.currentValue ?? 0)}
                  hint="Cotação automática, valor manual ou rentabilidade da renda fixa (CDI/taxa)"
                  tone="patrimony"
                  masked
                />
                <MetricCard
                  icon={ArrowDownCircle}
                  label="Total líquido investido"
                  value={formatCurrency(summary.netInvested ?? 0)}
                  hint="Aportes − retiradas"
                  masked
                />
                <MetricCard
                  icon={TrendingUp}
                  label="Resultado nominal"
                  value={formatCurrency(summary.nominalResult ?? 0)}
                  hint={(summary.netInvested ?? 0) > 0
                    ? `${(((summary.nominalResult ?? 0) / summary.netInvested) * 100).toFixed(2).replace('.', ',')}% sobre o líquido investido · atualizado automaticamente`
                    : 'Patrimônio − líquido investido'}
                  tone={(summary.nominalResult ?? 0) < 0 ? 'negative' : 'positive'}
                  masked
                />
                <MetricCard
                  icon={CalendarDays}
                  label="Investimentos do mês"
                  value={formatCurrency(summary.monthlyInvestments ?? 0)}
                  hint={currentMonthLabel ? `Aportes em ${currentMonthLabel}` : 'Aportes do mês atual'}
                  masked
                />
              </div>

              {warnings.length > 0 && (
                <p className="form-hint" role="status">
                  {warnings.slice(0, 3).join(' ')}
                  {warnings.length > 3 ? ` (+${warnings.length - 3} aviso(s))` : ''}
                </p>
              )}

              <div className="investment-charts-grid" style={{ marginTop: '24px' }}>
                <section className="section" aria-labelledby="distribution-title">
                  <div className="section-header">
                    <h2 id="distribution-title" className="section-title">Distribuição por classe</h2>
                  </div>
                  <Card className="investment-chart-card investment-distribution-card">
                    <CardContent>
                      {distributionData.length > 0 ? (
                        <DonutChart
                          data={distributionData}
                          centerLabel="Patrimônio"
                          ariaLabel="Distribuição do patrimônio por classe de ativo"
                        />
                      ) : (
                        <p className="form-hint">Nenhum ativo com valor para distribuir.</p>
                      )}
                    </CardContent>
                  </Card>
                </section>

                <section className="section" aria-labelledby="evolution-title">
                  <div className="section-header investment-section-header">
                    <h2 id="evolution-title" className="section-title">Evolução do patrimônio</h2>
                    <div className="period-selector" role="group" aria-label="Período da evolução">
                      {[6, 12, 24, 'all'].map(period => (
                        <button
                          key={String(period)}
                          type="button"
                          className={evolutionPeriod === period ? 'active' : ''}
                          onClick={() => setEvolutionPeriod(period)}
                          aria-pressed={evolutionPeriod === period}
                        >
                          {period === 'all' ? 'Tudo' : `${period}m`}
                        </button>
                      ))}
                    </div>
                  </div>
                  <Card className="investment-chart-card investment-evolution-card">
                    <CardContent>
                      {evolutionData.length > 0 ? (
                        <MonthlyContributionsChart
                          data={evolutionData.map(item => ({
                            month: item.month,
                            label: item.label,
                            value: item.cumulative,
                            invested: item.invested
                          }))}
                          valueLabel="Patrimônio"
                          tooltipLines={item => [
                            `Patrimônio: ${formatCurrency(item.value)}`,
                            `Aplicado: ${formatCurrency(item.invested ?? 0)}`
                          ]}
                          ariaLabel="Evolução do patrimônio por mês"
                        />
                      ) : (
                        <p className="form-hint">Sem movimentações para montar a evolução.</p>
                      )}
                      {hasEstimatedEvolution && (
                        <p className="form-hint">
                          Meses sem cotação usam o custo como valor estimado.
                        </p>
                      )}
                      {evolutionData.length === 1 && (
                        <p className="form-hint">
                          Com um único mês registrado, a barra representa o patrimônio atual.
                        </p>
                      )}
                    </CardContent>
                  </Card>
                </section>
              </div>

              <section className="section" aria-labelledby="summary-list-title">
                <div className="section-header">
                  <h2 id="summary-list-title" className="section-title">Seus investimentos</h2>
                </div>
                {positions.length === 0 ? (
                  <EmptyState
                    title="Nenhum investimento cadastrado"
                    description="Cadastre um ativo e registre a primeira movimentação."
                    action={<Button variant="primary" onClick={() => openAssetModal()}>Novo investimento</Button>}
                  />
                ) : (
                  <div className="table-container" tabIndex={0} role="region" aria-label="Tabela com rolagem horizontal">
                    <table className="table">
                      <caption className="sr-only">Seus investimentos</caption>
                      <thead>
                        <tr><th scope="col">Ativo</th><th scope="col">Classe</th><th scope="col">Valor atual</th><th scope="col">Participação</th></tr>
                      </thead>
                      <tbody>
                        {positions.map(position => (
                          <tr key={position.id}>
                            <td>
                              <strong>{position.name}</strong>
                              {position.ticker && <div className="form-hint" style={{ margin: 0 }}>{position.ticker}</div>}
                            </td>
                            <td>{position.assetClass}</td>
                            <td>{position.currentValue === null ? 'Indisponível' : formatCurrency(position.currentValue)}</td>
                            <td>{(position.share ?? 0).toFixed(1)}%</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
              <InvestmentsSmartTools positions={positions} />
            </section>
          )}

          {activeTab === 'portfolio' && (
            <section className="section">
              <div className="section-header" style={{ flexWrap: 'wrap', gap: '12px' }}>
                <h2 className="section-title">Carteira ({filteredPositions.length})</h2>
                <div className="investment-toolbar">
                  <select
                    className="form-select"
                    value={portfolioFilter}
                    onChange={event => setPortfolioFilter(event.target.value)}
                    aria-label="Filtrar por classe"
                  >
                    <option value="all">Todas as classes</option>
                    {[...new Set(positions.map(position => position.assetClass))].map(assetClass => (
                      <option key={assetClass} value={assetClass}>{assetClass}</option>
                    ))}
                  </select>
                  <Button variant="primary" onClick={() => openAssetModal()}>Novo investimento</Button>
                </div>
              </div>

              {filteredPositions.length === 0 ? (
                <EmptyState
                  title="Carteira vazia"
                  description="Cadastre seu primeiro investimento para acompanhar o patrimônio."
                  action={<Button variant="primary" onClick={() => openAssetModal()}>Novo investimento</Button>}
                />
              ) : (
                <div className="table-container" tabIndex={0} role="region" aria-label="Tabela com rolagem horizontal">
                  <table className="table">
                    <caption className="sr-only">Carteira de investimentos</caption>
                    <thead>
                      <tr>
                        <th scope="col">Ativo</th><th scope="col">Classe</th><th scope="col">Qtd</th><th scope="col">Valor atual</th>
                        <th scope="col">Última cotação</th><th scope="col">Atualizada em</th><th scope="col">Ações</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredPositions.map(position => (
                        <tr key={position.id}>
                          <td>
                            <strong>{position.name}</strong>
                            <div className="form-hint" style={{ margin: 0 }}>
                              {position.ticker || position.institution || position.assetClass}
                            </div>
                          </td>
                          <td>{position.assetClass}</td>
                          <td>{position.quantity ? Number(position.quantity).toLocaleString('pt-BR', { maximumFractionDigits: 8 }) : '—'}</td>
                          <td>
                            {position.currentValue === null ? 'Indisponível' : formatCurrency(position.currentValue)}
                            {position.valueSource === 'cost' && (
                              <div className="form-hint" style={{ margin: 0 }}>custo (sem cotação)</div>
                            )}
                            {position.valueSource === 'cdi_estimate' && (
                              <div className="form-hint" style={{ margin: 0, color: 'var(--color-success)' }}>rentabilidade automática (CDI)</div>
                            )}
                            {position.valueSource === 'rate_estimate' && (
                              <div className="form-hint" style={{ margin: 0, color: 'var(--color-success)' }}>rentabilidade automática (taxa contratada)</div>
                            )}
                            {position.valueSource === 'market' && position.lastQuoteAt && (
                              <div className="form-hint" style={{ margin: 0 }}>cotação automática</div>
                            )}
                            {position.valueSource === 'manual' && (
                              <div className="form-hint" style={{ margin: 0 }}>
                                corrigido manualmente{position.currentPriceAt ? ` em ${formatDate(position.currentPriceAt)}` : ''} · rende automaticamente daí em diante
                              </div>
                            )}
                          </td>
                          <td>{position.currentPrice === null ? '—' : formatCurrency(position.currentPrice)}</td>
                          <td>{position.lastQuoteAt ? formatDate(position.lastQuoteAt) : '—'}</td>
                          <td>
                            <div className="table-actions">
                              <Button variant="ghost" size="sm" onClick={() => openAssetModal(position)}>Editar</Button>
                              {(!position.marketPrice || position.assetClass === 'Renda fixa') && (
                                <Button variant="ghost" size="sm" onClick={() => openValueModal(position)}>Valor atual</Button>
                              )}
                              <Button variant="ghost" size="sm" onClick={() => openMovementModal('initial', null, position.id)}>Posição inicial</Button>
                              <Button variant="ghost" size="sm" className="btn-danger-ghost" onClick={() => deleteAsset(position)}>Excluir</Button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {activeTab === 'movements' && (
            <section className="section">
              <div className="section-header" style={{ flexWrap: 'wrap', gap: '12px' }}>
                <h2 className="section-title">Movimentações ({filteredOperations.length})</h2>
                <div className="investment-toolbar">
                  <select
                    className="form-select"
                    value={movementFilter.investmentId}
                    onChange={event => setMovementFilter({ ...movementFilter, investmentId: event.target.value })}
                    aria-label="Filtrar por investimento"
                  >
                    <option value="all">Todos os investimentos</option>
                    {positions.map(position => (
                      <option key={position.id} value={position.id}>{position.name}</option>
                    ))}
                  </select>
                  <select
                    className="form-select"
                    value={movementFilter.kind}
                    onChange={event => setMovementFilter({ ...movementFilter, kind: event.target.value })}
                    aria-label="Filtrar por tipo"
                  >
                    <option value="all">Todos os tipos</option>
                    <option value="aporte">Aporte</option>
                    <option value="retirada">Retirada</option>
                    <option value="initial">Posição inicial</option>
                  </select>
                  <Button variant="secondary" onClick={() => openMovementModal('aporte')}>Novo aporte</Button>
                  <Button variant="secondary" onClick={() => openMovementModal('retirada')}>Nova retirada</Button>
                  <Button variant="secondary" onClick={() => openMovementModal('initial')}>Posição inicial</Button>
                </div>
              </div>

              {filteredOperations.length === 0 ? (
                <EmptyState
                  title="Nenhuma movimentação"
                  description="Registre um aporte, uma retirada ou uma posição inicial."
                  action={<Button variant="primary" onClick={() => openMovementModal('aporte')}>Novo aporte</Button>}
                />
              ) : (
                <div className="table-container" tabIndex={0} role="region" aria-label="Tabela com rolagem horizontal">
                  <table className="table">
                    <caption className="sr-only">Histórico de movimentações de investimentos</caption>
                    <thead>
                      <tr>
                        <th scope="col">Data</th><th scope="col">Ativo</th><th scope="col">Tipo</th><th scope="col">Qtd</th>
                        <th scope="col">Preço unit.</th><th scope="col">Valor</th><th scope="col">Ações</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredOperations.map(operation => (
                        <tr key={operation.id}>
                          <td>{formatDate(operation.date)}</td>
                          <td>{getAssetName(operation.investmentId)}</td>
                          <td>
                            <Badge variant={OPERATION_KIND[operation.type] === 'retirada' ? 'warning' : 'info'}>
                              {KIND_LABELS[OPERATION_KIND[operation.type]] || operation.type}
                            </Badge>
                          </td>
                          <td>{operation.quantity === null ? '—' : Number(operation.quantity).toLocaleString('pt-BR', { maximumFractionDigits: 8 })}</td>
                          <td>{operation.unitPrice === null ? '—' : formatCurrency(operation.unitPrice)}</td>
                          <td>{formatCurrency(operation.netAmount)}</td>
                          <td>
                            <div className="table-actions">
                              <Button variant="ghost" size="sm" onClick={() => openMovementModal(OPERATION_KIND[operation.type], operation)}>Editar</Button>
                              <Button variant="ghost" size="sm" className="btn-danger-ghost" onClick={() => deleteMovement(operation)}>Excluir</Button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}
        </>
      )}
      </div>

      <AssetModal
        state={assetModal}
        form={assetForm}
        errors={assetErrors}
        formError={assetFormError}
        saving={isSavingAsset}
        onChange={setAssetForm}
        onSubmit={saveAsset}
        onClose={() => setAssetModal(null)}
      />

      <MovementModal
        state={movementModal}
        form={movementForm}
        errors={movementErrors}
        saving={isSavingMovement}
        positions={positions}
        onChange={setMovementForm}
        onSubmit={saveMovement}
        onClose={() => setMovementModal(null)}
      />

      <Modal
        isOpen={Boolean(valueModal)}
        onClose={() => setValueModal(null)}
        title="Atualizar valor atual"
        size="sm"
      >
        {valueModal && (
          <form onSubmit={saveValue} noValidate>
            <p className="form-hint" style={{ marginTop: 0 }}>
              {valueModal.asset.name}: informe o saldo real atual (ex.: o que aparece no Inter).
              {Number(valueModal.asset.quantity) > 0
                ? ' O valor será multiplicado pela quantidade.'
                : ' Sem quantidade, o valor é tratado como total.'}
              {' '}Ele vira a âncora de hoje: a rentabilidade automática passa a render a partir deste valor.
            </p>
            <Input
              name="manual-value"
              label={Number(valueModal.asset.quantity) > 0 ? 'Preço atual por unidade' : 'Valor atual total'}
              type="number"
              step="0.00000001"
              min="0"
              value={valueInput}
              onChange={event => { setValueInput(event.target.value); if (valueError) setValueError('') }}
              error={valueError}
              required
            />
            <div className="card-footer">
              <Button variant="secondary" type="button" onClick={() => setValueModal(null)} disabled={isSavingValue}>Cancelar</Button>
              <Button variant="primary" type="submit" loading={isSavingValue}>Salvar valor</Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  )
}

function AssetModal({ state, form, errors, formError, saving, onChange, onSubmit, onClose }) {
  const isFixedIncome = form.type === 'Renda Fixa'

  return (
    <Modal isOpen={Boolean(state)} onClose={onClose} title={state?.editing ? 'Editar investimento' : 'Novo investimento'} size="lg">
      <form onSubmit={onSubmit} noValidate>
        <Input
          name="asset-name"
          label="Nome do ativo"
          value={form.name}
          onChange={event => onChange({ ...form, name: event.target.value })}
          error={errors.name}
          placeholder="Ex: TAEE11, CDB Inter"
          required
        />
        <div className="form-grid-2">
          <Select
            name="asset-class"
            label="Classe"
            value={form.type}
            onChange={event => onChange({ ...form, type: event.target.value })}
            options={ASSET_TYPES.map(type => ({ value: type, label: type }))}
            error={errors.type}
            required
          />
          {!isFixedIncome && (
            <Input
              name="asset-ticker"
              label="Ticker (opcional)"
              value={form.ticker}
              onChange={event => onChange({ ...form, ticker: event.target.value.toUpperCase() })}
              placeholder="Ex: TAEE11"
            />
          )}
        </div>

        {isFixedIncome ? (
          <>
            <div className="form-grid-2">
              <Select
                name="asset-fixed-income-type"
                label="Tipo de título"
                value={form.fixedIncomeType}
                onChange={event => onChange({ ...form, fixedIncomeType: event.target.value })}
                options={FIXED_INCOME_TYPES}
                placeholder="Selecione o título"
              />
              <Input
                name="asset-institution"
                label="Emissor / instituição"
                value={form.institution}
                onChange={event => onChange({ ...form, institution: event.target.value })}
                placeholder="Ex: Banco Inter"
              />
            </div>
            <div className="form-grid-2">
              <Select
                name="asset-indexer"
                label="Indexador"
                value={form.indexer}
                onChange={event => onChange({ ...form, indexer: event.target.value })}
                options={INDEXERS}
                placeholder="Selecione o indexador"
              />
              <Select
                name="asset-remuneration"
                label="Forma de remuneração"
                value={form.remuneration}
                onChange={event => onChange({ ...form, remuneration: event.target.value })}
                options={REMUNERATIONS}
                placeholder="Selecione"
              />
            </div>
            <div className="form-grid-2">
              <Input
                name="asset-cdi-percent"
                label="Rendimento em relação ao CDI"
                type="number"
                min="0"
                max="200"
                step="0.01"
                value={form.cdiPercent}
                onChange={event => onChange({ ...form, cdiPercent: event.target.value })}
                error={errors.cdiPercent}
                placeholder="Ex.: 100% (igual ao CDI)"
              />
              <Input
                name="asset-rate"
                label="Taxa contratada (% a.a.)"
                type="number"
                min="0"
                step="0.01"
                value={form.rate}
                onChange={event => onChange({ ...form, rate: event.target.value })}
                placeholder="Ex: 11.5"
              />
            </div>
            <div className="form-grid-2">
              <Input
                name="asset-liquidity"
                label="Liquidez"
                value={form.liquidity}
                onChange={event => onChange({ ...form, liquidity: event.target.value })}
                placeholder="Ex: diária, no vencimento"
              />
              <Input
                name="asset-maturity"
                label="Vencimento (opcional)"
                type="date"
                value={form.maturityDate}
                onChange={event => onChange({ ...form, maturityDate: event.target.value })}
              />
            </div>
          </>
        ) : (
          <Input
            name="asset-institution"
            label="Instituição / corretora (opcional)"
            value={form.institution}
            onChange={event => onChange({ ...form, institution: event.target.value })}
            placeholder="Ex: XP Investimentos"
          />
        )}

        <Textarea
          name="asset-notes"
          label="Observações (opcional)"
          value={form.notes}
          onChange={event => onChange({ ...form, notes: event.target.value })}
          rows={3}
        />
        {formError && <p className="form-error" role="alert">{formError}</p>}
        <div className="card-footer">
          <Button variant="secondary" type="button" onClick={onClose} disabled={saving}>Cancelar</Button>
          <Button variant="primary" type="submit" loading={saving}>
            {state?.editing ? 'Salvar alterações' : 'Criar investimento'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}

function MovementModal({ state, form, errors, saving, positions, onChange, onSubmit, onClose }) {
  if (!state) return null

  const asset = positions.find(position => position.id === form.investmentId) || null
  const isFixedIncome = asset?.assetClass === 'Renda fixa'
  const kind = state.kind
  const isEditing = Boolean(state.editing)
  const preview = computeOperationPreview({
    type: kind === 'initial'
      ? 'initial_position'
      : kind === 'retirada'
        ? (isFixedIncome ? 'redemption' : 'sell')
        : (isFixedIncome ? 'contribution' : 'buy'),
    quantity: form.quantity,
    unitPrice: form.unitPrice,
    fees: 0,
    amount: form.amount
  })

  return (
    <Modal isOpen onClose={onClose} title={`${KIND_LABELS[kind]}${isEditing ? ' · editar' : ''}`} size="md">
      <form onSubmit={onSubmit} noValidate>
        <Select
          name="movement-investment"
          label="Investimento"
          value={form.investmentId}
          onChange={event => onChange({ ...form, investmentId: event.target.value })}
          options={positions.map(position => ({
            value: position.id,
            label: `${position.name} · ${position.assetClass}`
          }))}
          placeholder={positions.length === 0 ? 'Nenhum investimento cadastrado' : 'Selecione o investimento'}
          error={errors.investmentId}
          disabled={isEditing}
          required
        />

        {positions.length === 0 && (
          <p className="form-hint" role="status">
            Cadastre um investimento na aba Carteira antes de lançar.
          </p>
        )}

        {asset && (
          <p className="form-hint">
            {asset.assetClass}
            {Number(asset.quantity) > 0 && ` · posição ${Number(asset.quantity).toLocaleString('pt-BR', { maximumFractionDigits: 8 })}`}
            {asset.averagePrice !== null && ` · preço médio ${formatCurrency(asset.averagePrice)}`}
          </p>
        )}

        <Input
          name="movement-date"
          label="Data"
          type="date"
          value={form.date}
          onChange={event => onChange({ ...form, date: event.target.value })}
          error={errors.date}
          required
        />

        {kind !== 'initial' && !isFixedIncome && (
          <div className="form-grid-2">
            <Input
              name="movement-quantity"
              label="Quantidade"
              type="number"
              step="0.00000001"
              min="0"
              value={form.quantity}
              onChange={event => onChange({ ...form, quantity: event.target.value })}
              error={errors.quantity}
              placeholder="Ex: 10"
            />
            <Input
              name="movement-unit-price"
              label="Preço unitário"
              type="number"
              step="0.00000001"
              min="0"
              value={form.unitPrice}
              onChange={event => onChange({ ...form, unitPrice: event.target.value })}
              error={errors.unitPrice}
              placeholder="Ex: 25.00"
            />
          </div>
        )}

        {kind !== 'initial' && isFixedIncome && (
          <Input
            name="movement-amount"
            label="Valor"
            type="number"
            step="0.01"
            min="0"
            value={form.amount}
            onChange={event => onChange({ ...form, amount: event.target.value })}
            error={errors.amount}
            placeholder="Ex: 1000.00"
          />
        )}

        {kind === 'initial' && (
          <>
            <div className="form-grid-2">
              <Input
                name="movement-quantity"
                label="Quantidade (opcional)"
                type="number"
                step="0.00000001"
                min="0"
                value={form.quantity}
                onChange={event => onChange({ ...form, quantity: event.target.value })}
              />
              <Input
                name="movement-unit-price"
                label="Preço médio (opcional)"
                type="number"
                step="0.00000001"
                min="0"
                value={form.unitPrice}
                onChange={event => onChange({ ...form, unitPrice: event.target.value })}
              />
            </div>
            <Input
              name="movement-amount"
              label="Valor total de custo (alternativa)"
              type="number"
              step="0.01"
              min="0"
              value={form.amount}
              onChange={event => onChange({ ...form, amount: event.target.value })}
              error={errors.amount}
              placeholder="Ex: 5000.00"
            />
          </>
        )}

        <Textarea
          name="movement-notes"
          label="Observações (opcional)"
          value={form.notes}
          onChange={event => onChange({ ...form, notes: event.target.value })}
          rows={2}
        />

        {(preview.gross !== null || preview.total !== null) && (
          <p className="form-hint">
            {preview.gross !== null && <>Bruto: {formatCurrency(preview.gross)} · </>}
            {preview.total !== null && <>Total: {formatCurrency(preview.total)}</>}
          </p>
        )}

        <div className="card-footer">
          <Button variant="secondary" type="button" onClick={onClose} disabled={saving}>Cancelar</Button>
          <Button variant="primary" type="submit" loading={saving}>
            {isEditing ? 'Salvar alterações' : `Registrar ${KIND_LABELS[kind].toLowerCase()}`}
          </Button>
        </div>
      </form>
    </Modal>
  )
}

export default Investments
