

import { useState, useMemo } from 'react'
import { Wallet } from 'lucide-react'
import { dataService } from '../../services/dataService'
import { readPreferences } from '../../services/preferences'
import { formatCurrency, formatMonthYear } from '../../utils/formatters'
import { calculateBudgetForecast } from '../../services/budgetForecast'
import {
  Button,
  Input,
  Select,
  Modal,
  Card,
  CardContent,
  useFeedback,
  CardsSkeleton,
  ErrorState
} from '../../components/common'
import { useAsyncData } from '../../hooks/useAsyncData'
import { useMonth } from '../../context/monthState'
import '../../App.css'

const EMPTY_DATA = { budgets: [], categories: [], transactions: [] }

function buildMonthOptions(count = 24) {
  return Array.from({ length: count }, (_, i) => {
    const date = new Date()
    // Normalize before subtracting months so dates near month-end do not
    // overflow into the following month and produce duplicate options.
    date.setDate(1)
    date.setMonth(date.getMonth() - i)
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
  })
}

function Budgets({ onNavigate }) {
  const [monthOptions] = useState(() => buildMonthOptions(24))
  const { confirm, notify } = useFeedback()
  const { month: monthYear, setMonth: setMonthYear } = useMonth()
  const { data, loading, error, reload } = useAsyncData(async ({ signal }) => {
    const [budgets, categories, transactions] = await Promise.all([
      dataService.budgets.getByMonthYear(monthYear, { signal }),
      dataService.categories.getByType('expense', { signal }),
      dataService.transactions.getByMonthYear(monthYear, { signal })
    ])
    return { budgets, categories, transactions }
  }, [monthYear], { resetOnLoad: true })
  const budgets = data?.budgets ?? EMPTY_DATA.budgets
  const categories = data?.categories ?? EMPTY_DATA.categories
  const transactions = data?.transactions ?? EMPTY_DATA.transactions
  const [currentDay] = useState(() => Math.max(new Date().getUTCDate(), 1))
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [editingBudget, setEditingBudget] = useState(null)
  const [formData, setFormData] = useState({ categoryId: '', limit: '' })
  const [errors, setErrors] = useState({})
  const [isSaving, setIsSaving] = useState(false)
  const [copyingPrevious, setCopyingPrevious] = useState(false)

  const handleCopyPreviousMonth = async () => {
    const [year, month] = monthYear.split('-').map(Number)
    const previousDate = new Date(Date.UTC(year, month - 2, 1))
    const sourceMonth = `${previousDate.getUTCFullYear()}-${String(previousDate.getUTCMonth() + 1).padStart(2, '0')}`
    setCopyingPrevious(true)
    try {
      const result = await dataService.budgets.copyFromMonth(sourceMonth, monthYear)
      loadData()
      notify(result.copied ? `${result.copied} orçamento(s) copiado(s) de ${formatMonthYear(sourceMonth)}.${result.skipped ? ` ${result.skipped} já existiam e foram ignorados.` : ''}` : 'Não havia novos orçamentos para copiar.')
    } catch (copyError) {
      notify(copyError?.message || 'Não foi possível copiar os orçamentos.', { tone: 'error' })
    } finally { setCopyingPrevious(false) }
  }

  const loadData = reload

  const budgetProgress = useMemo(() => {
    return dataService.calculations.getBudgetProgress(budgets, transactions, categories)
  }, [budgets, transactions, categories])

  const totalBudget = budgetProgress.reduce((sum, b) => sum + b.limit, 0)
  const totalSpent = budgetProgress.reduce((sum, b) => sum + b.spent, 0)
  const totalRemaining = totalBudget - totalSpent

  const handleOpenModal = (budget = null) => {
    if (budget) {
      setEditingBudget(budget)
      setFormData({ categoryId: budget.categoryId, limit: String(budget.limit) })
    } else {
      setEditingBudget(null)
      const monthlyLimit = Number(readPreferences().monthlyLimit)
      setFormData({
        categoryId: '',
        limit: Number.isFinite(monthlyLimit) && monthlyLimit > 0 ? String(monthlyLimit) : ''
      })
    }
    setErrors({})
    setIsModalOpen(true)
  }

  const handleCloseModal = () => {
    setIsModalOpen(false)
    setEditingBudget(null)
    setFormData({ categoryId: '', limit: '' })
    setErrors({})
  }

  const validateForm = () => {
    const newErrors = {}
    if (!formData.categoryId) {
      newErrors.categoryId = categories.length === 0
        ? 'Crie uma categoria de despesa antes de definir um orçamento.'
        : 'Selecione uma categoria'
    } else if (budgets.some(budget =>
      budget.id !== editingBudget?.id && budget.categoryId === formData.categoryId
    )) {
      newErrors.categoryId = 'Já existe um orçamento para esta categoria neste mês'
    }
    if (!formData.limit || Number(formData.limit) <= 0) newErrors.limit = 'Informe um valor válido'
    setErrors(newErrors)
    return Object.keys(newErrors).length === 0
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!validateForm() || isSaving) return

    const budgetData = {
      monthYear,
      categoryId: formData.categoryId,
      limit: Number(formData.limit)
    }

    setIsSaving(true)
    try {
      if (editingBudget) {
        await dataService.budgets.update(editingBudget.id, budgetData)
      } else {
        await dataService.budgets.create(budgetData)
      }

      loadData()
      handleCloseModal()
    } catch (saveError) {
      notify(saveError?.message || 'Não foi possível salvar o orçamento.', { tone: 'error' })
    } finally {
      setIsSaving(false)
    }
  }

  const handleDelete = async (id) => {
    const confirmed = await confirm({
      title: 'Excluir orçamento?',
      message: 'O limite definido para esta categoria neste período será removido.',
      warning: 'As movimentações da categoria não serão afetadas.',
      confirmText: 'Excluir orçamento',
      variant: 'danger'
    })

    if (confirmed) {
      try {
        await dataService.budgets.delete(id)
        loadData()
      } catch (deleteError) {
        notify(deleteError?.message || 'Não foi possível excluir o orçamento.', { tone: 'error' })
      }
    }
  }

  const getCategory = (categoryId) => {
    return categories.find(c => c.id === categoryId)
  }

  return (
    <div className="page-container">
      <header className="page-header">
        <div className="page-header-content">
          <h1 className="page-header-title">Orçamentos</h1>
          <p className="page-header-subtitle">Defina limites mensais por categoria e acompanhe seus gastos</p>
        </div>
        <div className="page-header-actions">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <label htmlFor="budget-month" className="filter-label">Período</label>
            <select
              id="budget-month"
              value={monthYear}
              onChange={(e) => setMonthYear(e.target.value)}
              className="form-select"
              style={{ width: 'auto', minWidth: '200px' }}
            >
              {monthOptions.map((value) => (
                <option key={value} value={value}>
                  {formatMonthYear(value)}
                </option>
              ))}
            </select>
          </div>
          <Button variant="secondary" onClick={handleCopyPreviousMonth} loading={copyingPrevious}>
            Copiar mês anterior
          </Button>
          <Button variant="primary" onClick={() => handleOpenModal()}>
            Novo orçamento
          </Button>
        </div>
      </header>

      {error && <ErrorState message={error.message} onRetry={reload} />}

      {data && (
        <div className="summary-grid">
          <Card className="summary-card balance">
            <p className="summary-card-label">Total orçado</p>
            <p className="summary-card-value">{formatCurrency(totalBudget)}</p>
          </Card>
          <Card className="summary-card expense">
            <p className="summary-card-label">Total gasto</p>
            <p className="summary-card-value">{formatCurrency(totalSpent)}</p>
          </Card>
          <Card className="summary-card income">
            <p className="summary-card-label">Disponível</p>
            <p className="summary-card-value">{formatCurrency(totalRemaining)}</p>
          </Card>
        </div>
      )}

      <section className="section">
        <div className="section-header">
          <h2 className="section-title">Orçamentos por categoria</h2>
        </div>

        {loading && !data ? (
          <CardsSkeleton count={4} />
        ) : budgetProgress.length === 0 ? (
          <Card className="empty-state budget-empty-state">
            <div className="empty-state-icon" aria-hidden="true">
              <Wallet size={28} strokeWidth={1.5} />
            </div>
            {categories.length === 0 ? (
              <>
                <h3 className="empty-state-title">Crie uma categoria de despesa</h3>
                <p className="empty-state-description">
                  Orçamentos são definidos por categoria de despesa. Crie a primeira em Categorias.
                </p>
                <Button variant="primary" onClick={() => onNavigate?.('categories')}>
                  Criar categoria de despesa
                </Button>
              </>
            ) : (
              <>
                <h3 className="empty-state-title">Nenhum orçamento definido</h3>
                <p className="empty-state-description">
                  Crie seu primeiro orçamento para começar a controlar seus gastos por categoria.
                </p>
                <Button variant="primary" onClick={() => handleOpenModal()}>
                  Criar orçamento
                </Button>
              </>
            )}
          </Card>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: '20px' }}>
            {budgetProgress.map((budget) => {
              const category = getCategory(budget.categoryId)
              const forecast = calculateBudgetForecast({
                monthYear,
                limit: budget.limit,
                spent: budget.spent,
                currentDay
              })
              return (
                <Card key={budget.id} className="card-hover budget-card">
                  <div className="card-header budget-card-header">
                    <div>
                      <h3 className="card-title">{category?.name || 'Categoria desconhecida'}</h3>
                    </div>
                    <div className="budget-card-actions">
                      <Button variant="ghost" size="sm" onClick={() => handleOpenModal(budget)}>
                        Editar
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => handleDelete(budget.id)}>
                        Excluir
                      </Button>
                    </div>
                  </div>
                  <CardContent>
                    <div className="budget-info">
                      <div className="budget-info-block">
                        <p className="budget-info-label">Gasto no mês</p>
                        <h3
                          className={`budget-info-value${budget.status === 'danger' ? ' is-over-limit' : ''}`}
                        >
                          {formatCurrency(budget.spent)}
                        </h3>
                      </div>
                      <div className="budget-info-divider" aria-hidden="true" />
                      <div className="budget-info-block">
                        <p className="budget-info-label">Limite</p>
                        <h3 className="budget-info-value">{formatCurrency(budget.limit)}</h3>
                      </div>
                    </div>
                    <div className="budget-progress-block">
                      <div className="budget-progress-labels">
                        <span>Consumo do limite</span>
                        <strong className={`budget-progress-percent ${budget.status}`}>{budget.percentage}%</strong>
                      </div>
                      <div className="progress budget-progress">
                        <div
                          className={`progress-fill ${budget.status}`}
                          style={{ width: `${Math.min(budget.percentage, 100)}%` }}
                        ></div>
                      </div>
                      <p className={`budget-remaining ${budget.status}`}>
                        {budget.percentage >= 100
                          ? `${formatCurrency(budget.spent - budget.limit)} acima do limite`
                          : `${formatCurrency(budget.remaining)} disponíveis`}
                      </p>
                      <p className="form-hint" style={{ marginTop: '0.35rem', marginBottom: 0 }}>
                        Projeção no ritmo atual: <strong>{formatCurrency(forecast.projectedSpent)}</strong>
                        {forecast.estimatedExhaustDay
                          ? ` · pode atingir 100% no dia ${forecast.estimatedExhaustDay}`
                          : ' · dentro do limite previsto'}
                      </p>
                    </div>
                  </CardContent>
                </Card>
              )
            })}
          </div>
        )}
      </section>

      <Modal
        isOpen={isModalOpen}
        onClose={handleCloseModal}
        title={editingBudget ? 'Editar orçamento' : 'Novo orçamento'}
        size="md"
      >
        <form onSubmit={handleSubmit} noValidate>
          <Select
            label="Categoria"
            value={formData.categoryId}
            onChange={(e) => setFormData({ ...formData, categoryId: e.target.value })}
            error={errors.categoryId}
            options={categories.map(c => ({ value: c.id, label: c.name }))}
            placeholder="Selecione uma categoria"
            required
          />
          {categories.length === 0 && (
            <p className="form-hint" role="status">
              Crie uma categoria de despesa antes de definir um orçamento.
            </p>
          )}
          <Input
            label="Limite mensal"
            type="number"
            step="0.01"
            min="0.01"
            value={formData.limit}
            onChange={(e) => setFormData({ ...formData, limit: e.target.value })}
            error={errors.limit}
            placeholder="Ex: 500.00"
            required
          />
          <div className="card-footer">
            <Button variant="secondary" type="button" onClick={handleCloseModal}>
              Cancelar
            </Button>
            <Button variant="primary" type="submit" loading={isSaving}>
              {editingBudget ? 'Salvar alterações' : 'Criar orçamento'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  )
}

export default Budgets
