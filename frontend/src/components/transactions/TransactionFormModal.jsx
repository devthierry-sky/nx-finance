

import { useEffect, useState } from 'react'
import { CreditCard } from 'lucide-react'
import { dataService } from '../../services/dataService'
import { getCardOptionLabel, getInvoicePeriodFor } from '../../services/creditCardInvoices'
import {
  buildMonthlyInstallmentDates,
  formatInstallmentDescription,
  hasInstallmentSuffix
} from '../../services/transactionInstallments'
import {
  Button,
  Input,
  Textarea,
  Select,
  Modal
} from '../common'

function getTodayString() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date())
}

function createEmptyForm(type = 'expense', creditCardId = '') {
  return {
    description: '',
    amount: '',
    type,
    categoryId: '',
    date: getTodayString(),
    endDate: '',
    notes: '',
    creditCardId: type === 'expense' ? creditCardId : ''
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
    creditCardId: transaction.type === 'expense' ? transaction.creditCardId || '' : ''
  }
}

function formatInvoiceDate(value) {
  return new Date(`${value}T12:00:00`).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' })
}

export function TransactionFormModal({
  isOpen,
  onClose,
  transaction = null,
  onSaved,
  defaultType = 'expense',
  defaultCreditCardId = '',
  initialValues = null,
  onNavigateToCards
}) {
  if (!isOpen) return null
  return (
    <TransactionFormContent
      onClose={onClose}
      transaction={transaction}
      onSaved={onSaved}
      defaultType={defaultType}
      defaultCreditCardId={defaultCreditCardId}
      initialValues={initialValues}
      onNavigateToCards={onNavigateToCards}
    />
  )
}

function TransactionFormContent({
  onClose,
  transaction = null,
  onSaved,
  defaultType = 'expense',
  defaultCreditCardId = '',
  initialValues = null,
  onNavigateToCards
}) {
  const [categories, setCategories] = useState([])
  const [creditCards, setCreditCards] = useState([])
  const [categoriesLoading, setCategoriesLoading] = useState(true)
  const [creditCardsLoading, setCreditCardsLoading] = useState(true)
  const [formData, setFormData] = useState(() =>
    transaction ? formFromTransaction(transaction) : { ...createEmptyForm(defaultType, defaultCreditCardId), ...(initialValues || {}) }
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
        if (!controller.signal.aborted) { setCategoriesLoading(false); setCreditCardsLoading(false) }
      })

    return () => controller.abort()
  }, [])

  const availableCategories = categories.filter(c => c.type === formData.type)
  const installmentDates = !transaction && formData.endDate && formData.date && formData.endDate >= formData.date
    ? buildMonthlyInstallmentDates(formData.date, formData.endDate)
    : []
  const selectedCreditCard = creditCards.find(card => card.id === formData.creditCardId) || null
  const selectedPeriod = selectedCreditCard && formData.date
    ? getInvoicePeriodFor(installmentDates[0] || formData.date, selectedCreditCard)
    : null

  const validateForm = () => {
    const newErrors = {}
    if (!formData.description.trim()) newErrors.description = 'Informe a descrição'
    if (!formData.amount || Number(formData.amount) <= 0) newErrors.amount = 'Informe um valor válido'
    if (!formData.type) newErrors.type = 'Selecione o tipo'
    if (!formData.categoryId) newErrors.categoryId = 'Crie uma categoria antes de salvar esta movimentação.'
    if (!formData.date) newErrors.date = 'Informe a data'
    if (!transaction && !formData.endDate && formData.date > getTodayString()) newErrors.date = 'Para lançar uma data futura, informe também a data final.'
    if (!transaction && formData.endDate && formData.date && formData.endDate < formData.date) {
      newErrors.endDate = 'A data final não pode ser anterior à data inicial.'
    }
    if (!transaction && formData.endDate && hasInstallmentSuffix(formData.description)) {
      newErrors.description = 'Remova a numeração existente da descrição antes de criar um novo parcelamento.'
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
      creditCardId: formData.type === 'expense' ? formData.creditCardId || null : null,
      ...(transaction?.id ? {} : { endDate: formData.endDate || null }),
      // Ao editar, o vínculo com a ocorrência/investimento é preservado:
      // omiti-lo faria o backend tratar a edição como remoção do vínculo.
      ...(transaction?.id ? {
        recurringBillId: transaction.recurringBillId || null,
        recurringOccurrenceDate: transaction.recurringOccurrenceDate || null,
        investmentId: transaction.investmentId || null
      } : {})
    }

    setIsSaving(true)
    setSubmitError('')

    try {
      let savedTransaction
      let createdTransactions
      if (transaction?.id) {
        savedTransaction = await dataService.transactions.update(transaction.id, transactionData)
        createdTransactions = [savedTransaction]
      } else if (installmentDates.length > 1) {
        createdTransactions = await dataService.transactions.createInstallments(
          installmentDates.map((date, index) => ({
            ...transactionData,
            description: formatInstallmentDescription(baseDescription, index, installmentDates.length),
            date
          }))
        )
        savedTransaction = createdTransactions[0]
      } else {
        savedTransaction = await dataService.transactions.create(transactionData)
        createdTransactions = [savedTransaction]
      }

      onSaved?.(savedTransaction, createdTransactions, !transaction?.id)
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
      className="transaction-form-modal"
    >
      <form className="transaction-form" onSubmit={handleSubmit} noValidate>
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
            max={!transaction?.id && !formData.endDate ? getTodayString() : undefined}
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
            Serão lançadas {installmentDates.length} movimentações mensais (de {installmentDates[0].split('-').reverse().join('/')} até {installmentDates[installmentDates.length - 1].split('-').reverse().join('/')}). A primeira parcela é no mês seguinte à data inicial.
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
          onChange={(e) => setFormData({ ...formData, type: e.target.value, categoryId: '', creditCardId: e.target.value === 'expense' ? formData.creditCardId : '' })}
          error={errors.type}
          options={[
            { value: 'income', label: 'Receita' },
            { value: 'expense', label: 'Despesa' },
            { value: 'investment', label: 'Investimento' }
          ]}
          required
        />
        {formData.type === 'expense' && (
          <div className="transaction-card-field" data-tour="transaction-card">
            {creditCardsLoading ? (
              <p className="form-hint" role="status">Carregando seus cartões…</p>
            ) : creditCards.length > 0 ? (
              <>
                <Select
                  name="creditCardId"
                  label="Foi no cartão?"
                  value={formData.creditCardId}
                  onChange={event => setFormData({ ...formData, creditCardId: event.target.value })}
                  options={[
                    { value: '', label: 'Não — Pix, dinheiro ou conta' },
                    ...creditCards.map(card => ({ value: card.id, label: getCardOptionLabel(card) }))
                  ]}
                />
                <p className="form-hint">
                  Escolha o cartão somente quando a compra foi feita nele. Assim ela entra na fatura
                  desse cartão; se deixar “Não”, a despesa fica fora de qualquer fatura.
                </p>
                {selectedCreditCard && selectedPeriod && (
                  <p className="transaction-card-period" role="status">
                    <CreditCard size={15} aria-hidden="true" />
                    Vai para a fatura que fecha em {formatInvoiceDate(selectedPeriod.periodEnd)} ·
                    vence em {formatInvoiceDate(selectedPeriod.dueDate)}
                    {installmentDates.length > 1 ? ' · cada parcela entra na fatura da sua própria data' : ''}
                  </p>
                )}
              </>
            ) : (
              <div className="transaction-card-empty" role="status">
                <CreditCard size={16} aria-hidden="true" />
                <span>
                  Nenhum cartão cadastrado ainda. Cadastre um cartão (com dia de fechamento e
                  vencimento) para compras no crédito entrarem na fatura automaticamente.
                </span>
                {onNavigateToCards && (
                  <Button variant="ghost" size="sm" type="button" onClick={onNavigateToCards}>
                    Cadastrar cartão
                  </Button>
                )}
              </div>
            )}
          </div>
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
          <Button variant="secondary" type="button" onClick={onClose} disabled={isSaving} data-tour="transaction-cancel">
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
