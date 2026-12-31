

import { useState, useMemo } from 'react'
import { Target } from 'lucide-react'
import { dataService } from '../../services/dataService'
import { formatCurrency, formatDate } from '../../utils/formatters'
import GoalSimulatorsPanel from '../../components/goals/GoalSimulatorsPanel'
import {
  Button,
  Input,
  Select,
  Modal,
  Card,
  CardContent,
  Badge,
  useFeedback,
  CardsSkeleton,
  ErrorState
} from '../../components/common'
import { useAsyncData } from '../../hooks/useAsyncData'
import '../../App.css'

const EMPTY_DATA = { goals: [], categories: [] }

function getTodayStart() {
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  return today.getTime()
}

function Goals() {
  const [todayStart] = useState(getTodayStart)
  const { confirm, notify } = useFeedback()
  const { data, loading, error, reload } = useAsyncData(async ({ signal }) => {
    const [goals, categories] = await Promise.all([
      dataService.goals.getAll({ signal }),
      dataService.categories.getAll({ signal })
    ])
    return { goals, categories }
  }, [])
  const goals = data?.goals ?? EMPTY_DATA.goals
  const categories = data?.categories ?? EMPTY_DATA.categories
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [editingGoal, setEditingGoal] = useState(null)
  const [formData, setFormData] = useState({
    name: '',
    targetAmount: '',
    currentAmount: '',
    deadline: '',
    categoryId: ''
  })
  const [errors, setErrors] = useState({})
  const [isSaving, setIsSaving] = useState(false)

  const loadData = reload

  const goalsWithProgress = useMemo(() => {
    return dataService.calculations.getGoalProgress(goals)
  }, [goals])

  const completedGoals = goalsWithProgress.filter(g => g.isCompleted).length
  const totalTarget = goalsWithProgress.reduce((sum, g) => sum + g.targetAmount, 0)
  const totalCurrent = goalsWithProgress.reduce((sum, g) => sum + g.currentAmount, 0)
  const overallProgress = totalTarget > 0 ? Math.round((totalCurrent / totalTarget) * 100) : 0

  const handleOpenModal = (goal = null) => {
    if (goal) {
      setEditingGoal(goal)
      setFormData({
        name: goal.name,
        targetAmount: String(goal.targetAmount),
        currentAmount: String(goal.currentAmount),
        deadline: goal.deadline || '',
        categoryId: goal.categoryId || ''
      })
    } else {
      setEditingGoal(null)
      setFormData({
        name: '',
        targetAmount: '',
        currentAmount: '0',
        deadline: '',
        categoryId: ''
      })
    }
    setErrors({})
    setIsModalOpen(true)
  }

  const handleCloseModal = () => {
    setIsModalOpen(false)
    setEditingGoal(null)
    setFormData({
      name: '',
      targetAmount: '',
      currentAmount: '0',
      deadline: '',
      categoryId: ''
    })
    setErrors({})
  }

  const validateForm = () => {
    const newErrors = {}
    if (!formData.name.trim()) newErrors.name = 'Informe o nome da meta'
    if (!formData.targetAmount || Number(formData.targetAmount) <= 0) newErrors.targetAmount = 'Informe um valor alvo válido'
    if (formData.currentAmount && Number(formData.currentAmount) < 0) newErrors.currentAmount = 'Valor atual não pode ser negativo'
    setErrors(newErrors)
    return Object.keys(newErrors).length === 0
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!validateForm() || isSaving) return

    const goalData = {
      name: formData.name.trim(),
      targetAmount: Number(formData.targetAmount),
      currentAmount: Number(formData.currentAmount) || 0,
      deadline: formData.deadline || null,
      categoryId: formData.categoryId || null
    }

    setIsSaving(true)
    try {
      const previousAmount = editingGoal ? (Number(editingGoal.currentAmount) || 0) : 0
      const delta = Math.round((goalData.currentAmount - previousAmount) * 100) / 100

      if (editingGoal) {
        await dataService.goals.update(editingGoal.id, goalData)
      } else {
        await dataService.goals.create(goalData)
      }

      if (formData.syncTransaction && delta > 0) {
        const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date())
        await dataService.transactions.create({
          description: `Aporte na meta: ${goalData.name}`,
          amount: delta,
          type: 'investment',
          date: today,
          categoryId: goalData.categoryId || null,
          creditCardId: null,
          notes: 'Vinculado automaticamente à meta'
        })
      }

      loadData()
      handleCloseModal()
    } catch (saveError) {
      notify(saveError?.message || 'Não foi possível salvar a meta.', { tone: 'error' })
    } finally {
      setIsSaving(false)
    }
  }

  const handleDelete = async (id) => {
    const confirmed = await confirm({
      title: 'Excluir meta?',
      message: 'A meta e o progresso registrado serão removidos permanentemente.',
      warning: 'Esta ação não afeta suas movimentações.',
      confirmText: 'Excluir meta',
      variant: 'danger'
    })

    if (confirmed) {
      try {
        await dataService.goals.delete(id)
        loadData()
      } catch (deleteError) {
        notify(deleteError?.message || 'Não foi possível excluir a meta.', { tone: 'error' })
      }
    }
  }

  const getCategory = (categoryId) => {
    return categories.find(c => c.id === categoryId)
  }

  const getDaysRemaining = (deadline) => {
    const deadlineDate = new Date(`${deadline}T00:00:00`)
    const diff = deadlineDate.getTime() - todayStart
    return Math.ceil(diff / (1000 * 60 * 60 * 24))
  }

  return (
    <div className="page-container">
      <header className="page-header">
        <div className="page-header-content">
          <h1 className="page-header-title">Metas</h1>
          <p className="page-header-subtitle">Acompanhe suas metas financeiras e veja seu progresso</p>
        </div>
        <div className="page-header-actions">
          <Button variant="primary" onClick={() => handleOpenModal()}>
            Nova meta
          </Button>
        </div>
      </header>

      {error && <ErrorState message={error.message} onRetry={reload} />}

      {data && (
        <div className="summary-grid">
          <Card className="summary-card balance">
            <p className="summary-card-label">Progresso geral</p>
            <p className="summary-card-value">{overallProgress}%</p>
          </Card>
          <Card className="summary-card income">
            <p className="summary-card-label">Metas concluídas</p>
            <p className="summary-card-value">{completedGoals} / {goalsWithProgress.length}</p>
          </Card>
          <Card className="summary-card investment">
            <p className="summary-card-label">Total alvo</p>
            <p className="summary-card-value">{formatCurrency(totalTarget)}</p>
          </Card>
        </div>
      )}

      <section className="section">
        <div className="section-header">
          <h2 className="section-title">Suas metas</h2>
        </div>

        {loading && !data ? (
          <CardsSkeleton count={4} />
        ) : goalsWithProgress.length === 0 ? (
          <Card className="empty-state">
            <div className="empty-state-icon" aria-hidden="true">
              <Target size={28} strokeWidth={1.5} />
            </div>
            <h3 className="empty-state-title">Nenhuma meta criada</h3>
            <p className="empty-state-description">
              Defina suas metas financeiras para manter o foco e acompanhar sua evolução.
            </p>
            <Button variant="primary" onClick={() => handleOpenModal()}>
              Criar primeira meta
            </Button>
          </Card>
        ) : (
          <div className="goal-grid">
            {goalsWithProgress.map((goal) => {
              const category = goal.categoryId ? getCategory(goal.categoryId) : null
              const daysRemaining = goal.deadline ? getDaysRemaining(goal.deadline) : null
              const isOverdue = daysRemaining !== null && daysRemaining < 0 && !goal.isCompleted

              return (
                <Card key={goal.id} className="card-hover goal-card">
                  <div className="card-header">
                    <div>
                      <h3 className="card-title">{goal.name}</h3>
                      {category && <Badge variant="info" size="sm">{category.name}</Badge>}
                    </div>
                    <div className="table-actions">
                      <Button variant="ghost" size="sm" onClick={() => handleOpenModal(goal)}>
                        Editar
                      </Button>
                      <Button variant="ghost" size="sm" className="btn-danger-ghost" onClick={() => handleDelete(goal.id)}>
                        Excluir
                      </Button>
                    </div>
                  </div>
                  <CardContent>
                    <div className="progress">
                      <div
                        className={`progress-fill ${goal.isCompleted ? 'normal' : goal.percentage >= 80 ? 'warning' : 'normal'}`}
                        style={{ width: `${Math.min(goal.percentage, 100)}%` }}
                      ></div>
                    </div>

                    <div className="goal-card-values">
                      <span>{formatCurrency(goal.currentAmount)} de {formatCurrency(goal.targetAmount)}</span>
                      <strong>{goal.percentage}%</strong>
                    </div>

                    <div className="goal-card-meta">
                      <span>Prazo: {goal.deadline ? formatDate(goal.deadline) : 'Sem prazo'}</span>
                      <span style={{ color: goal.isCompleted ? 'var(--color-success)' : isOverdue ? 'var(--color-danger)' : 'var(--color-warning)' }}>
                        {goal.isCompleted
                          ? 'Concluída'
                          : !goal.deadline
                            ? 'Sem prazo definido'
                            : isOverdue
                              ? `${Math.abs(daysRemaining)} dias atrasado`
                              : `${daysRemaining} dias restantes`}
                      </span>
                    </div>

                    {goal.isCompleted && (
                      <div className="goal-completed">
                        <span>Meta alcançada</span>
                      </div>
                    )}
                  </CardContent>
                </Card>
              )
            })}
          </div>
        )}
      </section>

      <GoalSimulatorsPanel goals={goalsWithProgress} />

      <Modal
        isOpen={isModalOpen}
        onClose={handleCloseModal}
        title={editingGoal ? 'Editar meta' : 'Nova meta'}
        size="md"
      >
        <form onSubmit={handleSubmit} noValidate>
          <Input
            label="Nome da meta"
            value={formData.name}
            onChange={(e) => setFormData({ ...formData, name: e.target.value })}
            error={errors.name}
            placeholder="Ex: Reserva de emergência"
            required
          />
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
            <Input
              label="Valor alvo"
              type="number"
              step="0.01"
              min="0.01"
              value={formData.targetAmount}
              onChange={(e) => setFormData({ ...formData, targetAmount: e.target.value })}
              error={errors.targetAmount}
              placeholder="Ex: 10000.00"
              required
            />
            <Input
              label="Valor atual"
              type="number"
              step="0.01"
              min="0"
              value={formData.currentAmount}
              onChange={(e) => setFormData({ ...formData, currentAmount: e.target.value })}
              error={errors.currentAmount}
              placeholder="Ex: 0.00"
            />
          </div>
          <Input
            label="Data limite (opcional)"
            type="date"
            value={formData.deadline}
            onChange={(e) => setFormData({ ...formData, deadline: e.target.value })}
            error={errors.deadline}
          />
          <Select
            label="Categoria (opcional)"
            value={formData.categoryId}
            onChange={(e) => setFormData({ ...formData, categoryId: e.target.value })}
            options={categories.map(c => ({ value: c.id, label: c.name }))}
            placeholder="Selecione uma categoria"
          />
          <label style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '12px', fontSize: '0.875rem', color: 'var(--color-text-secondary)', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={Boolean(formData.syncTransaction)}
              onChange={(e) => setFormData({ ...formData, syncTransaction: e.target.checked })}
            />
            Lançar diferença nas movimentações do mês (como investimento)
          </label>
          <div className="card-footer">
            <Button variant="secondary" type="button" onClick={handleCloseModal}>
              Cancelar
            </Button>
            <Button variant="primary" type="submit" loading={isSaving}>
              {editingGoal ? 'Salvar alterações' : 'Criar meta'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  )
}

export default Goals