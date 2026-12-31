import { useMemo, useRef, useState } from 'react'
import { BookmarkPlus, Sparkles, X } from 'lucide-react'
import { Badge, Button, Card } from '../common'
import { parseNaturalLanguageTransaction } from '../../services/naturalLanguageTransaction'
import { buildMonthlyInstallmentDatesByCount, formatInstallmentDescription } from '../../services/transactionInstallments'
import {
  deleteFilterView,
  listSavedFilterViews,
  saveFilterView
} from '../../services/savedFilterViews'
import { formatCurrency } from '../../utils/formatters'

function TransactionsSmartBar({
  categories = [],
  creditCards = [],
  filters = null,
  onApplyFilters = null,
  onQuickCreate,
  onNotify,
  showSavedViews = true
}) {
  const [quickText, setQuickText] = useState('')
  const [quickType, setQuickType] = useState('auto')
  const [submitting, setSubmitting] = useState(false)
  const [savedViews, setSavedViews] = useState(() => listSavedFilterViews())
  const [viewName, setViewName] = useState('')
  const [referenceDate] = useState(() => new Date().toISOString().slice(0, 10))
  const quickInputRef = useRef(null)

  const parsed = useMemo(() => {
    if (!quickText.trim()) return null
    return parseNaturalLanguageTransaction(quickText, {
      referenceDate,
      cards: creditCards,
      categories
    })
  }, [quickText, referenceDate, creditCards, categories])
  const previewType = quickType === 'auto' ? parsed?.type : quickType
  const previewInstallmentCount = previewType === 'expense' ? (parsed?.installmentCount || 1) : 1

  const handleQuickKeyDown = (event) => {
    if (event.key !== ' ' || event.isComposing) return
    const input = event.currentTarget
    const value = input.value
    const start = input.selectionStart ?? value.length
    const end = input.selectionEnd ?? start
    const left = value.slice(0, start).replace(/\s+$/, '')
    const right = value.slice(end).replace(/^\s+/, '')
    if (!left || /-$/.test(left)) return
    event.preventDefault()
    const nextValue = `${left} - ${right}`
    const nextCursor = left.length + 3
    setQuickText(nextValue)
    requestAnimationFrame(() => {
      quickInputRef.current?.setSelectionRange(nextCursor, nextCursor)
    })
  }

  const handleQuickSubmit = async (event) => {
    event.preventDefault()
    if (!parsed || !parsed.amount) {
      onNotify?.('Informe um valor válido (ex.: "almoço 42,50 ontem").', { tone: 'error' })
      return
    }
    setSubmitting(true)
    const type = quickType === 'auto' ? parsed.type : quickType
    const parsedCategory = categories.find((category) => category.id === parsed.categoryId)
    try {
      const installmentCount = type === 'expense' ? (parsed.installmentCount || 1) : 1
      const amountCents = Math.round(parsed.amount * 100)
      const installmentDates = installmentCount > 1
        ? buildMonthlyInstallmentDatesByCount(parsed.date, installmentCount)
        : []
      if (installmentCount > 1 && installmentDates.length !== installmentCount) {
        throw new Error('Não foi possível montar as datas das parcelas.')
      }
      const basePayload = {
        description: parsed.description,
        amount: parsed.amount,
        date: parsed.date,
        type,
        categoryId: parsedCategory?.type === type ? parsed.categoryId : null,
        creditCardId: type === 'expense' ? (parsed.creditCardId || null) : null,
        notes: ''
      }
      const endDate = installmentDates.at(-1) || null
      await onQuickCreate?.({
        ...basePayload,
        ...(installmentCount > 1 ? {
          installments: installmentDates.map((date, index) => ({
            ...basePayload,
            description: formatInstallmentDescription(parsed.description, index, installmentCount),
            amount: Math.floor(amountCents / installmentCount) / 100 + (index === installmentCount - 1 ? (amountCents % installmentCount) / 100 : 0),
            date,
            endDate
          }))
        } : {})
      })
      setQuickText('')
      setQuickType('auto')
      onNotify?.(installmentCount > 1
        ? `Compra registrada em ${installmentCount} parcelas mensais.`
        : 'Lançamento criado com sucesso!')
    } catch (error) {
      onNotify?.(error?.message || 'Não foi possível criar o lançamento.', { tone: 'error' })
    } finally {
      setSubmitting(false)
    }
  }

  const handleSaveView = () => {
    const clean = viewName.trim()
    if (!clean) return
    try {
      saveFilterView({ name: clean, filters: filters || {} })
      setSavedViews(listSavedFilterViews())
      setViewName('')
      onNotify?.(`Visão "${clean}" salva.`)
    } catch (error) {
      onNotify?.(error?.message || 'Erro ao salvar visão.', { tone: 'error' })
    }
  }

  const handleDeleteView = (id) => {
    deleteFilterView(id)
    setSavedViews(listSavedFilterViews())
  }

  return (
    <Card style={{ padding: '18px 20px', marginBottom: '16px', display: 'grid', gap: '12px' }}>
      <form onSubmit={handleQuickSubmit} style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flex: '1 1 280px' }}>
          <span
            style={{
              width: '34px',
              height: '34px',
              borderRadius: '10px',
              background: 'rgba(59, 130, 246, 0.14)',
              color: 'var(--color-primary)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0
            }}
          >
            <Sparkles size={16} aria-hidden="true" />
          </span>
          <input
            type="text"
            className="form-input"
            ref={quickInputRef}
            value={quickText}
            onChange={(e) => setQuickText(e.target.value)}
            onKeyDown={handleQuickKeyDown}
            placeholder='Ex.: "almoço 42,50 ontem nubank" ou "celular 900 3x inter"'
            aria-label="Lançamento rápido por linguagem natural"
            style={{ width: '100%' }}
          />
        </div>
        <select
          className="form-input"
          value={quickType}
          onChange={(event) => setQuickType(event.target.value)}
          aria-label="Tipo do lançamento rápido"
          style={{ width: 'auto', minWidth: '132px' }}
        >
          <option value="auto">Tipo automático</option>
          <option value="expense">Despesa</option>
          <option value="income">Receita</option>
        </select>
        <Button type="submit" variant="primary" size="md" loading={submitting} disabled={!parsed?.amount}>
          Lançar
        </Button>
      </form>

      {parsed && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', fontSize: '0.85rem', color: 'var(--color-text-secondary)' }}>
          <span>Prévia:</span>
          <strong style={{ color: 'var(--color-text-primary)' }}>{parsed.description}</strong>
          <Badge variant={previewType === 'income' ? 'success' : 'danger'} size="sm">
            {previewType === 'income' ? 'Receita' : 'Despesa'}
          </Badge>
          <span>{parsed.amount ? formatCurrency(parsed.amount) : 'sem valor'}</span>
          {previewInstallmentCount > 1 && (
            <span>· {previewInstallmentCount}x de {formatCurrency(Math.floor(Math.round(parsed.amount * 100) / previewInstallmentCount) / 100)}</span>
          )}
          <span>· {parsed.date}</span>
        </div>
      )}

      {showSavedViews && onApplyFilters && (
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center', paddingTop: '4px', borderTop: '1px solid var(--color-border-primary)' }}>
          <input
            type="text"
            className="form-input"
            value={viewName}
            onChange={(e) => setViewName(e.target.value)}
            placeholder="Nome da visão favorita"
            aria-label="Nome da visão favorita"
            style={{ maxWidth: '220px', fontSize: '0.85rem' }}
          />
          <Button type="button" variant="secondary" size="sm" onClick={handleSaveView} disabled={!viewName.trim()}>
            <BookmarkPlus size={14} aria-hidden="true" />
            <span>Salvar filtro</span>
          </Button>
          {savedViews.map((view) => (
            <span
              key={view.id}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '4px 10px',
                borderRadius: '999px',
                background: 'var(--color-bg-secondary)',
                border: '1px solid var(--color-border-primary)',
                fontSize: '0.8rem'
              }}
            >
              <button
                type="button"
                onClick={() => onApplyFilters(view.filters)}
                style={{ background: 'none', border: 'none', color: 'var(--color-text-primary)', cursor: 'pointer', padding: 0, fontWeight: 500 }}
              >
                {view.name}
              </button>
              <button
                type="button"
                onClick={() => handleDeleteView(view.id)}
                aria-label={`Remover visão ${view.name}`}
                style={{ background: 'none', border: 'none', color: 'var(--color-text-secondary)', cursor: 'pointer', padding: 0, display: 'inline-flex' }}
              >
                <X size={12} aria-hidden="true" />
              </button>
            </span>
          ))}
        </div>
      )}
    </Card>
  )
}

export default TransactionsSmartBar
