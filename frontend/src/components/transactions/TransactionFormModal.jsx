

import { useEffect, useState } from 'react'
import { dataService } from '../../services/dataService'
import {
  buildMonthlyInstallmentDates,
  formatInstallmentDescription
} from '../../services/transactionInstallments'
import {
  Button,
  Input,
  Textarea,
  Select,
  Modal
} from '../common'

function getTodayString() {
  const today = new Date()
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
}

function createEmptyForm(type = 'expense') {
  return {
    description: '',
    amount: '',
    type,
    categoryId: '',
    date: getTodayString(),
    endDate: '',
    notes: '',
    creditCardId: ''
  }
}

const CATEGORY_TYPE_LABELS = {
  income: 'receita',
  expense: 'despesa',
  investment: 'investimento'
}

function formFromTransaction(transaction) {
  return {
    description: transaction.description,
    amount: String(transaction.amount),
    type: transaction.type,
    categoryId: transaction.categoryId || '',
    date: transaction.date,
    endDate: '',
    notes: transaction.notes || '',
    creditCardId: transaction.creditCardId || ''
  }
}

export function TransactionFormModal({
  isOpen,
  onClose,
  transaction = null,
  onSaved,
  defaultType = 'expense'
}) {
  if (!isOpen) return null
  return (
    <TransactionFormContent
      onClose={onClose}
      transaction={transaction}
      onSaved={onSaved}
      defaultType={defaultType}
    />
  )
}

function TransactionFormContent({
  onClose,
  transaction = null,
  onSaved,
  defaultType = 'expense'
}) {
  const [categories, setCategories] = useState([])
  const [creditCards, setCreditCards] = useState([])
  const [categoriesLoading, setCategoriesLoading] = useState(true)
  const [formData, setFormData] = useState(() =>
    transaction ? formFromTransaction(transaction) : createEmptyForm(defaultType)
  )
  const [errors, setErrors] = useState({})
  const [submitError, setSubmitError] = useState('')
  const [isSaving, setIsSaving] = useState(false)

  useEffect(() => {
    const controller = new AbortController()

    Promise.all([
      dataService.categories.getAll({ signal: controller.signal }),
      dataService.creditCards.getAll({ signal: controller.signal })
    ])
      .then(([loadedCategories, loadedCards]) => { setCategories(loadedCategories); setCreditCards(loadedCards) })
      .catch(error => {
        if (error?.name !== 'AbortError') {
          setSubmitError(error?.message || 'Não foi possível carregar as categorias.')
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setCategoriesLoading(false)
      })

    return () => controller.abort()
  }, [])

  const availableCategories = categories.filter(c => c.type === formData.type)
  const installmentDates = !transaction && formData.endDate && formData.date && formData.endDate >= formData.date
    ? buildMonthlyInstallmentDates(formData.date, formData.endDate)
    : []

  const validateForm = () => {
    const newErrors = {}
    if (!formData.description.trim()) newErrors.description = 'Informe a descrição'
    if (!formData.amount || Number(formData.amount) <= 0) newErrors.amount = 'Informe um valor válido'
    if (!formData.type) newErrors.type = 'Selecione o tipo'
    if (!formData.categoryId) newErrors.categoryId = 'Crie uma categoria antes de salvar esta movimentação.'
    if (!formData.date) newErrors.date = 'Informe a data'
    if (!transaction && formData.endDate && formData.date && formData.endDate < formData.date) {
      newErrors.endDate = 'A data final não pode ser anterior à data inicial.'
    }
    setErrors(newErrors)
    return Object.keys(newErrors).length === 0
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (!validateForm() || isSaving) return

    const baseDescription = formData.description.trim()
    const transactionData = {
      description: baseDescription,
      amount: Number(formData.amount),
      type: formData.type,
      categoryId: formData.categoryId,
      date: formData.date,
      notes: formData.notes.trim(),
      creditCardId: formData.type === 'expense' ? formData.creditCardId || null : null
    }

    setIsSaving(true)
    setSubmitError('')

    try {
      let savedTransaction
      if (transaction?.id) {
        savedTransaction = await dataService.transactions.update(transaction.id, transactionData)
      } else if (installmentDates.length > 1) {
        for (let index = 0; index < installmentDates.length; index++) {
          const created = await dataService.transactions.create({
            ...transactionData,
            description: formatInstallmentDescription(baseDescription, index, installmentDates.length),
            date: installmentDates[index]
          })
          if (index === 0) savedTransaction = created
        }
      } else {
        savedTransaction = await dataService.transactions.create(transactionData)
      }

      onSaved?.(savedTransaction)
      onClose?.()
    } catch (error) {
      // Mantém o formulário aberto e os dados preenchidos em caso de falha.
      setSubmitError(error?.message || 'Não foi possível salvar a movimentação.')
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={transaction?.id ? 'Editar movimentação' : 'Nova movimentação'}
      size="md"
    >
      <form onSubmit={handleSubmit} noValidate>
        <Input
          name="description"
          label="Descrição"
          value={formData.description}
          onChange={(e) => setFormData({ ...formData, description: e.target.value })}
          error={errors.description}
          placeholder="Ex: Salário, Supermercado, Investimento"
          required
        />
        <div className="form-grid-2">
          <Input
            name="date"
            label={transaction?.id ? 'Data' : 'Data inicial'}
            type="date"
            value={formData.date}
            onChange={(e) => setFormData({ ...formData, date: e.target.value })}
            error={errors.date}
            required
          />
          {!transaction?.id && (
            <Input
              name="endDate"
              label="Data final (opcional)"
              type="date"
              min={formData.date || undefined}
              value={formData.endDate}
              onChange={(e) => setFormData({ ...formData, endDate: e.target.value })}
              error={errors.endDate}
            />
          )}
        </div>
        {installmentDates.length > 1 && (
          <p className="form-hint" role="status">
            Serão lançadas {installmentDates.length} movimentações mensais (de {installmentDates[0].split('-').reverse().join('/')} até {installmentDates[installmentDates.length - 1].split('-').reverse().join('/')}).
          </p>
        )}
        <Input
          name="amount"
          label="Valor"
          type="number"
          step="0.01"
          min="0.01"
          value={formData.amount}
          onChange={(e) => setFormData({ ...formData, amount: e.target.value })}
          error={errors.amount}
          placeholder="Ex: 1500.00"
          required
        />
        <Select
          name="type"
          label="Tipo"
          value={formData.type}
          onChange={(e) => setFormData({ ...formData, type: e.target.value, categoryId: '' })}
          error={errors.type}
          options={[
            { value: 'income', label: 'Receita' },
            { value: 'expense', label: 'Despesa' },
            { value: 'investment', label: 'Investimento' }
          ]}
          required
        />
        {formData.type === 'expense' && creditCards.length > 0 && (
          <Select
            name="creditCardId"
            label="Pago no cartão (opcional)"
            value={formData.creditCardId}
            onChange={event => setFormData({ ...formData, creditCardId: event.target.value })}
            options={creditCards.map(card => ({ value: card.id, label: card.name }))}
            placeholder="Não é uma compra no cartão"
          />
        )}
        <Select
          name="categoryId"
          label="Categoria"
          value={formData.categoryId}
          onChange={(e) => setFormData({ ...formData, categoryId: e.target.value })}
          error={errors.categoryId}
          options={availableCategories.map(c => ({ value: c.id, label: c.name }))}
          placeholder={categoriesLoading ? 'Carregando categorias…' : 'Selecione uma categoria'}
          disabled={categoriesLoading}
          required
        />
        {availableCategories.length === 0 && !categoriesLoading && (
          <p className="form-hint" role="status">
            Nenhuma categoria de {CATEGORY_TYPE_LABELS[formData.type]} cadastrada. Crie uma em Categorias.
          </p>
        )}
        <Textarea
          name="notes"
          label="Observações (opcional)"
          value={formData.notes}
          onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
          placeholder="Detalhes adicionais..."
          rows={3}
        />
        {submitError && (
          <p className="form-error" role="alert">{submitError}</p>
        )}
        <div className="card-footer">
          <Button variant="secondary" type="button" onClick={onClose} disabled={isSaving}>
            Cancelar
          </Button>
          <Button variant="primary" type="submit" loading={isSaving}>
            {transaction?.id ? 'Salvar alterações' : 'Salvar movimentação'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}

export default TransactionFormModal
