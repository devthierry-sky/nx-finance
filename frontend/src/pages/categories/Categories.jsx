import { useState, useMemo } from 'react'
import { dataService } from '../../services/dataService'
import { formatCurrency } from '../../utils/formatters'
import {
  Button,
  Input,
  Modal,
  Card,
  CardContent,
  Badge,
  TypeBadge,
  Tooltip,
  Select,
  useFeedback,
  CardsSkeleton,
  ErrorState
} from '../../components/common'
import { useAsyncData } from '../../hooks/useAsyncData'
import { usePersistentState } from '../../hooks/usePersistentState'
import { 
  DollarSign, 
  Monitor, 
  TrendingUp, 
  Wallet, 
  Home, 
  Utensils,
  Bus, 
  HeartPulse, 
  BookOpen, 
  Gamepad2, 
  ShoppingBag, 
  CreditCard, 
  Landmark, 
  BarChart, 
  Package, 
  Bitcoin,
  Gem,
  Tags,
  Zap,
  Droplets,
  Dumbbell,
  Wifi,
  Smartphone,
  Car,
  Plane,
  PawPrint,
  Gift,
  Coffee,
  Music,
  Repeat,
  Pill,
  Wrench,
  Shirt,
  Receipt,
  PiggyBank,
  ShoppingCart,
  Fuel,
  ShieldCheck,
  Baby,
  HandCoins,
  Search
} from 'lucide-react'
import '../../App.css'

// Icon component mapping
const iconComponentMap = {
  DollarSign,
  Monitor,
  TrendingUp,
  Wallet,
  Home,
  Utensils,
  Bus,
  HeartPulse,
  BookOpen,
  Gamepad2,
  ShoppingBag,
  CreditCard,
  Landmark,
  BarChart,
  Package,
  Bitcoin,
  Gem,
  Zap,
  Droplets,
  Dumbbell,
  Wifi,
  Smartphone,
  Car,
  Plane,
  PawPrint,
  Gift,
  Coffee,
  Music,
  Repeat,
  Pill,
  Wrench,
  Shirt,
  Receipt,
  Fuel,
  ShieldCheck,
  Baby,
  HandCoins,
  PiggyBank,
  ShoppingCart
}

const LEGACY_ICON_MAP = {
  '💰': 'DollarSign',
  '💻': 'Monitor',
  '📈': 'TrendingUp',
  '💵': 'Wallet',
  '🏠': 'Home',
  '🍔': 'Utensils',
  '🚌': 'Bus',
  '🏥': 'HeartPulse',
  '📚': 'BookOpen',
  '🎮': 'Gamepad2',
  '🛍️': 'ShoppingBag',
  '🛍': 'ShoppingBag',
  '💸': 'CreditCard',
  '🏛️': 'Landmark',
  '🏛': 'Landmark',
  '📊': 'BarChart',
  '📦': 'Package',
  '₿': 'Bitcoin',
  '💎': 'Gem'
}


function getIconComponent(iconName, color) {
  const resolvedName = iconComponentMap[iconName] ? iconName : LEGACY_ICON_MAP[iconName]
  const IconComponent = iconComponentMap[resolvedName]
  if (IconComponent) {
    return <IconComponent size={24} color={color} />
  }
  return <span style={{ fontSize: '20px' }}>{iconName}</span>
}

const TYPE_COLORS = {
  income: '#3fb950',
  expense: '#f85149',
  investment: '#1f6feb'
}

const EMPTY_DATA = {
  categories: [],
  transactions: [],
  budgets: [],
  goals: [],
  recurringBills: []
}
const EMPTY_TRANSACTION_STATS = Object.freeze({})

const TYPE_LABELS = {
  income: 'Receitas',
  expense: 'Despesas',
  investment: 'Investimentos'
}

const categoryNameKey = (value) =>
  String(value ?? '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('pt-BR')

const DEFAULT_ICONS = [
  { name: 'DollarSign', component: DollarSign, label: 'Dinheiro' },
  { name: 'Wallet', component: Wallet, label: 'Carteira' },
  { name: 'Monitor', component: Monitor, label: 'Freelance' },
  { name: 'TrendingUp', component: TrendingUp, label: 'Investimentos' },
  { name: 'Landmark', component: Landmark, label: 'Banco / Renda Fixa' },
  { name: 'Bitcoin', component: Bitcoin, label: 'Cripto' },
  { name: 'PiggyBank', component: PiggyBank, label: 'Poupança' },
  { name: 'CreditCard', component: CreditCard, label: 'Cartão' },
  { name: 'Home', component: Home, label: 'Moradia' },
  { name: 'Zap', component: Zap, label: 'Energia' },
  { name: 'Droplets', component: Droplets, label: 'Água' },
  { name: 'Wifi', component: Wifi, label: 'Internet' },
  { name: 'Smartphone', component: Smartphone, label: 'Celular' },
  { name: 'Utensils', component: Utensils, label: 'Alimentação' },
  { name: 'ShoppingCart', component: ShoppingCart, label: 'Supermercado' },
  { name: 'Coffee', component: Coffee, label: 'Café e lanches' },
  { name: 'Car', component: Car, label: 'Carro' },
  { name: 'Bus', component: Bus, label: 'Transporte público' },
  { name: 'HeartPulse', component: HeartPulse, label: 'Saúde' },
  { name: 'Dumbbell', component: Dumbbell, label: 'Academia' },
  { name: 'BookOpen', component: BookOpen, label: 'Educação' },
  { name: 'Gamepad2', component: Gamepad2, label: 'Jogos e lazer' },
  { name: 'ShoppingBag', component: ShoppingBag, label: 'Compras' },
  { name: 'Shirt', component: Shirt, label: 'Roupas e acessórios' },
  { name: 'Plane', component: Plane, label: 'Viagens' },
  { name: 'PawPrint', component: PawPrint, label: 'Pets' },
  { name: 'Gift', component: Gift, label: 'Presentes' },
  { name: 'Music', component: Music, label: 'Streaming' },
  { name: 'Repeat', component: Repeat, label: 'Assinaturas' },
  { name: 'Wrench', component: Wrench, label: 'Manutenção' },
  { name: 'Receipt', component: Receipt, label: 'Impostos e taxas' },
  { name: 'Fuel', component: Fuel, label: 'Combustível' },
  { name: 'ShieldCheck', component: ShieldCheck, label: 'Seguro' },
  { name: 'Baby', component: Baby, label: 'Família e crianças' },
  { name: 'HandCoins', component: HandCoins, label: 'Empréstimos e dívidas' }
]

function Categories() {
  const { confirm, notify } = useFeedback()
  const { data, loading, error, reload } = useAsyncData(async ({ signal }) => {
    const [categories, transactionStats, budgets, goals, recurringBills] = await Promise.all([
      dataService.categories.getAll({ signal }),
      dataService.transactions.getCategoryStats({ signal }),
      dataService.budgets.getAll({ signal }),
      dataService.goals.getAll({ signal }),
      dataService.recurringBills.getAll({ signal })
    ])
    return { categories, transactionStats, budgets, goals, recurringBills }
  }, [])
  const categories = data?.categories ?? EMPTY_DATA.categories
  const transactionStats = data?.transactionStats ?? EMPTY_TRANSACTION_STATS
  const budgets = data?.budgets ?? EMPTY_DATA.budgets
  const goals = data?.goals ?? EMPTY_DATA.goals
  const recurringBills = data?.recurringBills ?? EMPTY_DATA.recurringBills
  const [activeTab, setActiveTab] = usePersistentState('categories:tab', 'all')
  const [categorySearch, setCategorySearch] = useState('')
  const [iconSearch, setIconSearch] = useState('')
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [editingCategory, setEditingCategory] = useState(null)
  const [formData, setFormData] = useState({
    name: '',
    type: 'expense',
    icon: 'CreditCard'
  })
  const [errors, setErrors] = useState({})
  const [reassignCategory, setReassignCategory] = useState(null)
  const [reassignTargetId, setReassignTargetId] = useState('')
  const [reassignError, setReassignError] = useState('')
  const [isReassigning, setIsReassigning] = useState(false)
  const [isSaving, setIsSaving] = useState(false)

  const loadData = reload

  const categoriesWithUsage = useMemo(() => {
    return categories.map(cat => {
      const transactionStat = transactionStats[cat.id] || { count: 0, amount: 0 }
      const linkedBudgets = budgets.filter(b => b.categoryId === cat.id)
      const linkedGoals = goals.filter(g => g.categoryId === cat.id)
      const linkedBills = recurringBills.filter(b => b.categoryId === cat.id)
      const totalAmount = Number(transactionStat.amount || 0)
      const referenceCount =
        Number(transactionStat.count || 0) +
        linkedBudgets.length +
        linkedGoals.length +
        linkedBills.length

      return {
        ...cat,
        transactionCount: Number(transactionStat.count || 0),
        budgetCount: linkedBudgets.length,
        goalCount: linkedGoals.length,
        recurringBillCount: linkedBills.length,
        referenceCount,
        totalAmount
      }
    })
  }, [categories, transactionStats, budgets, goals, recurringBills])

  const filteredCategories = useMemo(() => {
    const query = categorySearch.trim().toLocaleLowerCase('pt-BR')
    return categoriesWithUsage.filter(category =>
      (activeTab === 'all' || category.type === activeTab) &&
      (!query || category.name.toLocaleLowerCase('pt-BR').includes(query))
    )
  }, [categoriesWithUsage, activeTab, categorySearch])

  const filteredIcons = useMemo(() => {
    const query = iconSearch.trim().toLocaleLowerCase('pt-BR')
    if (!query) return DEFAULT_ICONS
    return DEFAULT_ICONS.filter(icon =>
      `${icon.label} ${icon.name}`.toLocaleLowerCase('pt-BR').includes(query)
    )
  }, [iconSearch])

  const reassignTargets = useMemo(() => {
    if (!reassignCategory) return []
    return categoriesWithUsage.filter(category =>
      category.type === reassignCategory.type && category.id !== reassignCategory.id
    )
  }, [categoriesWithUsage, reassignCategory])

  const handleOpenModal = (category = null) => {
    if (category) {
      const normalizedIcon = iconComponentMap[category.icon]
        ? category.icon
        : LEGACY_ICON_MAP[category.icon] || DEFAULT_ICONS[0].name

      setEditingCategory(category)
      setFormData({
        name: category.name,
        type: category.type,
        icon: normalizedIcon
      })
    } else {
      setEditingCategory(null)
      setFormData({
        name: '',
        type: 'expense',
        icon: DEFAULT_ICONS[0].name
      })
    }
    setErrors({})
    setIconSearch('')
    setIsModalOpen(true)
  }

  const handleCloseModal = () => {
    setIsModalOpen(false)
    setEditingCategory(null)
    setFormData({
      name: '',
      type: 'expense',
      icon: DEFAULT_ICONS[0].name
    })
    setErrors({})
    setIconSearch('')
  }

  const validateForm = () => {
    const newErrors = {}
    const nameKey = categoryNameKey(formData.name)
    const duplicate = nameKey
      ? categories.some(category =>
        category.id !== editingCategory?.id &&
        category.type === formData.type &&
        categoryNameKey(category.name) === nameKey
      )
      : false

    if (!nameKey) newErrors.name = 'Informe o nome da categoria'
    if (duplicate) newErrors.name = 'Já existe uma categoria com este nome neste tipo'
    if (!formData.type) newErrors.type = 'Selecione o tipo'
    setErrors(newErrors)
    return Object.keys(newErrors).length === 0
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!validateForm() || isSaving) return

    const categoryData = {
      name: formData.name,
      type: formData.type,
      color: TYPE_COLORS[formData.type],
      icon: formData.icon
    }

    setIsSaving(true)

    try {
      if (editingCategory) {
        await dataService.categories.update(editingCategory.id, categoryData)
        notify('Categoria atualizada com sucesso.')
      } else {
        await dataService.categories.create(categoryData)
        notify('Categoria criada com sucesso.')
      }

      loadData()
      handleCloseModal()
    } catch (error) {
      if (error?.field === 'name' || error?.field === 'type') {
        setErrors({ [error.field]: error.message })
        return
      }

      notify(error?.message || 'Não foi possível salvar a categoria.', { tone: 'error' })
    } finally {
      setIsSaving(false)
    }
  }

  const getUsageSummary = (category) => {
    const parts = []
    if (category.transactionCount > 0) {
      parts.push(`${category.transactionCount} movimenta${category.transactionCount !== 1 ? 'ções' : 'ção'}`)
    }
    if (category.budgetCount > 0) {
      parts.push(`${category.budgetCount} orçamento${category.budgetCount !== 1 ? 's' : ''}`)
    }
    if (category.goalCount > 0) {
      parts.push(`${category.goalCount} meta${category.goalCount !== 1 ? 's' : ''}`)
    }
    if (category.recurringBillCount > 0) {
      parts.push(`${category.recurringBillCount} conta${category.recurringBillCount !== 1 ? 's' : ''} recorrente${category.recurringBillCount !== 1 ? 's' : ''}`)
    }
    return parts.join(' · ')
  }

  const handleDelete = async (category) => {
    if (!category) return

    if (category.referenceCount > 0) {
      setReassignCategory(category)
      setReassignTargetId('')
      setReassignError('')
      return
    }

    const confirmed = await confirm({
      title: 'Excluir categoria?',
      message: `A categoria "${category.name}" será removida permanentemente.`,
      warning: 'Esta ação não pode ser desfeita.',
      confirmText: 'Excluir categoria',
      variant: 'danger'
    })

    if (!confirmed) return

    try {
      await dataService.categories.delete(category.id)
      notify('Categoria excluída com sucesso.')
      loadData()
    } catch (error) {
      notify(error?.message || 'Não foi possível excluir a categoria.', { tone: 'error' })
    }
  }

  const handleCloseReassignModal = () => {
    setReassignCategory(null)
    setReassignTargetId('')
    setReassignError('')
  }

  const handleConfirmReassign = async () => {
    if (!reassignCategory) return

    setReassignError('')
    setIsReassigning(true)

    try {
      if (reassignTargetId) {
        await dataService.categories.reassignAndDelete(reassignCategory.id, reassignTargetId)
        handleCloseReassignModal()
        loadData()
        notify('Categoria excluída e vínculos reatribuídos com sucesso.')
      } else {
        await dataService.categories.delete(reassignCategory.id)
        handleCloseReassignModal()
        loadData()
        notify('Categoria excluída. Os vínculos ficaram sem categoria.')
      }
    } catch (error) {
      if (error?.field === 'target') {
        setReassignError(error.message)
      } else {
        notify(error?.message || 'Não foi possível excluir a categoria.', { tone: 'error' })
      }
    } finally {
      setIsReassigning(false)
    }
  }

  const typeLocked = Boolean(editingCategory && editingCategory.referenceCount > 0)

  const handleTypeChange = (type) => {
    if (typeLocked) return

    const defaultIcon = DEFAULT_ICONS.find(i => 
      (type === 'income' && ['DollarSign', 'Monitor', 'TrendingUp', 'Wallet'].includes(i.name)) ||
      (type === 'expense' && ['Home', 'Utensils', 'Bus', 'HeartPulse', 'BookOpen', 'Gamepad2', 'ShoppingBag', 'CreditCard'].includes(i.name)) ||
      (type === 'investment' && ['Landmark', 'BarChart', 'Package', 'Bitcoin', 'Gem'].includes(i.name))
    )
    setFormData(prev => ({
      ...prev,
      type,
      icon: defaultIcon?.name || DEFAULT_ICONS[0].name
    }))
  }

  const handleIconSelect = (icon) => {
    setFormData(prev => ({ ...prev, icon }))
  }

  return (
    <div className="page-container">
      <header className="page-header">
        <div className="page-header-content">
          <h1 className="page-header-title">Categorias</h1>
          <p className="page-header-subtitle">Gerencie suas categorias de receitas, despesas e investimentos</p>
        </div>
        <div className="page-header-actions">
          <Button variant="primary" onClick={() => handleOpenModal()} data-tour="new-category">
            Nova categoria
          </Button>
        </div>
      </header>

      {error && <ErrorState message={error.message} onRetry={reload} />}

      <div className="category-controls">
      <div className="tabs" role="group" aria-label="Filtrar por tipo">
        <button
          type="button"
          aria-pressed={activeTab === 'all'}
          className={`tab ${activeTab === 'all' ? 'active' : ''}`}
          onClick={() => setActiveTab('all')}
        >
          Todas ({categoriesWithUsage.length})
        </button>
        <button
          type="button"
          aria-pressed={activeTab === 'income'}
          className={`tab ${activeTab === 'income' ? 'active' : ''}`}
          onClick={() => setActiveTab('income')}
        >
          Receitas ({categoriesWithUsage.filter(c => c.type === 'income').length})
        </button>
        <button
          type="button"
          aria-pressed={activeTab === 'expense'}
          className={`tab ${activeTab === 'expense' ? 'active' : ''}`}
          onClick={() => setActiveTab('expense')}
        >
          Despesas ({categoriesWithUsage.filter(c => c.type === 'expense').length})
        </button>
        <button
          type="button"
          aria-pressed={activeTab === 'investment'}
          className={`tab ${activeTab === 'investment' ? 'active' : ''}`}
          onClick={() => setActiveTab('investment')}
        >
          Investimentos ({categoriesWithUsage.filter(c => c.type === 'investment').length})
        </button>
      </div>
      <label className="category-search">
        <Search size={16} aria-hidden="true" />
        <span className="sr-only">Buscar categoria</span>
        <input
          type="search"
          value={categorySearch}
          onChange={event => setCategorySearch(event.target.value)}
          placeholder="Buscar categoria"
        />
      </label>
      </div>

      {loading && !data ? (
        <CardsSkeleton count={6} />
      ) : filteredCategories.length === 0 ? (
        <Card className="empty-state category-empty-state">
          <div className="empty-state-icon" aria-hidden="true">
            <Tags size={28} strokeWidth={1.5} />
          </div>
          <h3 className="empty-state-title">
            {categorySearch ? 'Nenhuma categoria encontrada' : activeTab === 'all' ? 'Nenhuma categoria cadastrada' : `Nenhuma categoria de ${TYPE_LABELS[activeTab].toLowerCase()}`}
          </h3>
          <p className="empty-state-description">
            {categorySearch
              ? `Não encontramos categorias com “${categorySearch}”. Tente outro nome ou limpe a busca.`
              : activeTab === 'all'
              ? 'Crie suas primeiras categorias para organizar suas movimentações.'
              : `Adicione categorias do tipo "${TYPE_LABELS[activeTab].toLowerCase()}" para organizá-las.`}
          </p>
          {categorySearch
            ? <Button variant="secondary" onClick={() => setCategorySearch('')}>Limpar busca</Button>
            : <Button variant="primary" onClick={() => handleOpenModal()}>Criar categoria</Button>}
        </Card>
      ) : (
        <div className="category-grid">
          {filteredCategories.map((category) => (
            <Card key={category.id} className="card-hover category-card">
              <div className="card-header category-card-header">
                <div className="category-card-identity">
                  <span
                    className="category-card-icon"
                    style={{
                      background: TYPE_COLORS[category.type] + '20',
                      color: TYPE_COLORS[category.type]
                    }}
                    aria-hidden="true"
                  >
                    {getIconComponent(category.icon, TYPE_COLORS[category.type])}
                  </span>
                  <div className="category-card-heading">
                    <h3 className="card-title category-card-title">{category.name}</h3>
                    <div className="category-card-badges">
                      <TypeBadge type={category.type} />
                      {category.referenceCount > 0 && (
                        <Badge variant="warning" size="sm">Em uso</Badge>
                      )}
                    </div>
                  </div>
                </div>
              </div>
              <CardContent>
                {category.referenceCount > 0 ? (
                  <p className="category-usage-summary">
                    Vínculos: {getUsageSummary(category)}
                  </p>
                ) : (
                  <p className="category-usage-summary is-empty">Sem vínculos</p>
                )}

                {category.transactionCount > 0 ? (
                  <div className="category-card-total">
                    <span>Total movimentado</span>
                    <strong style={{ color: TYPE_COLORS[category.type] }}>
                      {formatCurrency(category.totalAmount)}
                    </strong>
                  </div>
                ) : (
                  <p className="category-card-empty">Nenhuma movimentação registrada</p>
                )}

                <div className="category-card-actions">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => handleOpenModal(category)}
                  >
                    Editar
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="btn-danger-ghost"
                    onClick={() => handleDelete(category)}
                    aria-label={`Excluir categoria ${category.name}`}
                  >
                    Excluir
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Modal
        isOpen={isModalOpen}
        onClose={handleCloseModal}
        title={editingCategory ? 'Editar categoria' : 'Nova categoria'}
        size="md"
      >
        <form onSubmit={handleSubmit} noValidate>
          <Input
            name="category-name"
            label="Nome da categoria"
            value={formData.name}
            onChange={(e) => setFormData({ ...formData, name: e.target.value })}
            error={errors.name}
            placeholder="Ex: Alimentação"
            required
          />
          <div className="form-group">
            <label className="form-label">Tipo</label>
            <div className="type-selector" role="group" aria-label="Tipo da categoria">
              {Object.entries(TYPE_LABELS).map(([value, label]) => (
                <button
                  key={value}
                  aria-pressed={formData.type === value}
                  className={`type-option ${formData.type === value ? 'active' : ''}`}
                  type="button"
                  onClick={() => handleTypeChange(value)}
                  disabled={typeLocked}
                  style={{ '--type-color': TYPE_COLORS[value] }}
                >
                  <span className="type-option-dot" aria-hidden="true"></span>
                  <span>{label}</span>
                </button>
              ))}
            </div>
            {typeLocked && (
              <p className="form-hint">
                O tipo não pode ser alterado porque esta categoria possui vínculos.
              </p>
            )}
            {errors.type && (
              <p className="form-error" role="alert">{errors.type}</p>
            )}
          </div>
          <div className="form-group">
            <label className="form-label">Ícone</label>
            <label className="category-search category-icon-search">
              <Search size={16} aria-hidden="true" />
              <span className="sr-only">Buscar ícone</span>
              <input
                type="search"
                value={iconSearch}
                onChange={event => setIconSearch(event.target.value)}
                placeholder="Buscar ícone (ex.: combustível)"
              />
            </label>
            {filteredIcons.length > 0 ? <div className="icon-picker-grid">
              {filteredIcons.map((icon) => {
                const IconComponent = icon.component
                const isSelected = formData.icon === icon.name
                const typeColor = TYPE_COLORS[formData.type]
                return (
                  <Tooltip key={icon.name} content={icon.label} position="top">
                    <button
                      type="button"
                      onClick={() => handleIconSelect(icon.name)}
                      className={`icon-picker ${isSelected ? 'selected' : ''}`}
                      style={{
                        background: isSelected ? typeColor + '20' : 'var(--color-bg-tertiary)',
                        border: isSelected ? `2px solid ${typeColor}` : '1px solid var(--color-border-primary)'
                      }}
                      aria-label={`Ícone ${icon.label}`}
                      aria-pressed={isSelected}
                    >
                      <IconComponent size={22} color={isSelected ? typeColor : 'var(--color-text-secondary)'} />
                    </button>
                  </Tooltip>
                )
              })}
            </div> : <p className="form-hint">Nenhum ícone encontrado. Tente outro nome.</p>}
          </div>
          <div className="card-footer">
            <Button variant="secondary" type="button" onClick={handleCloseModal} data-tour="category-cancel">
              Cancelar
            </Button>
            <Button variant="primary" type="submit" loading={isSaving}>
              {editingCategory ? 'Salvar alterações' : 'Criar categoria'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={Boolean(reassignCategory)}
        onClose={handleCloseReassignModal}
        title="Excluir categoria"
        size="md"
        closeOnOverlayClick={!isReassigning}
      >
        {reassignCategory && (
          <>
            <p style={{ margin: '0 0 var(--space-3)', color: 'var(--color-text-secondary)', lineHeight: 'var(--line-height-relaxed)' }}>
              "{reassignCategory.name}" está em uso. Escolha uma categoria de destino ou exclua sem reatribuir; nenhum lançamento será apagado.
            </p>
            <p className="category-usage-summary">
              Vínculos: {getUsageSummary(reassignCategory)}
            </p>

            <Select
              name="reassign-target"
              label="Categoria de destino"
              value={reassignTargetId}
              onChange={(e) => {
                setReassignTargetId(e.target.value)
                if (reassignError) setReassignError('')
              }}
              options={[
                { value: '', label: 'Sem reatribuir (manter sem categoria)' },
                ...reassignTargets.map(category => ({ value: category.id, label: category.name }))
              ]}
              error={reassignError}
            />
            {reassignTargets.length === 0 && (
              <p className="form-hint" style={{ marginTop: 0 }}>
                Não há outra categoria deste tipo. Você pode excluir sem reatribuir; os vínculos ficarão sem categoria.
              </p>
            )}

            <div className="card-footer">
              <Button variant="secondary" type="button" onClick={handleCloseReassignModal}>
                Cancelar
              </Button>
              <Button
                variant="danger"
                type="button"
                onClick={handleConfirmReassign}
                loading={isReassigning}
              >
                {reassignTargetId ? 'Reatribuir e excluir' : 'Excluir sem reatribuir'}
              </Button>
            </div>
          </>
        )}
      </Modal>
    </div>
  )
}

export default Categories
