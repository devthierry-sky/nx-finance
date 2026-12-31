import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { FileSpreadsheet, FileText, Search, X, Filter, SlidersHorizontal, Upload, Trash2, Paperclip, CreditCard } from 'lucide-react'
import { getCardShortLabel } from '../services/creditCardInvoices'
import MonthSelector from '../components/dashboard/MonthSelector'
import { dataService } from '../services/dataService'
import { applyTransactionFilters, createDefaultFilters, getAvailableCategories, calculateTransactionSummary, hasActiveFilters, resetFilters, TRANSACTION_TYPES, SORT_OPTIONS } from '../services/transactionFilters'
import { formatCurrency, formatDate, formatMonthYear, getCurrentMonthYear } from '../utils/formatters'
import {
  Button,
  Card,
  TypeBadge,
  Badge,
  useFeedback,
  TableSkeleton,
  ErrorState,
  CopyStateIcon,
  Modal
} from '../components/common'
import { TransactionFormModal } from '../components/transactions/TransactionFormModal'
import { ExcelExportModal } from '../components/transactions/ExcelExportModal'
import { useValueVisibility, maskValue } from '../context/valueVisibility'
import { downloadPdfReport } from '../services/pdfExport'
import TransactionAttachmentsModal from '../components/transactions/TransactionAttachmentsModal'
import TransactionsSmartBar from '../components/transactions/TransactionsSmartBar'
import { useAsyncData } from '../hooks/useAsyncData'
import { usePersistentState } from '../hooks/usePersistentState'
import { useMonth } from '../context/monthState'
import { useTransactionUndo } from '../context/transactionUndoContext'
import { parseCsvStatement, parseOfxStatement } from '../services/statementImport'
import { extractReceiptFields } from '../services/receiptOcrParser'
import '../App.css'

const EMPTY_DATA = { transactions: [], categories: [], total: 0, totalPages: 0, page: 1 }
const EMPTY_CARDS = []

function Transactions({ onNavigate }) {
  const { confirm, notify } = useFeedback()
  const scheduleUndo = useTransactionUndo()
  const { hideValues } = useValueVisibility()
  const [filters, setFilters] = usePersistentState('transactions:filters', createDefaultFilters)
  const { month, setMonth } = useMonth()
  useEffect(() => { setMonth(getCurrentMonthYear()) }, [setMonth])
  const [page, setPage] = useState(1)
  const { data, loading, error, reload } = useAsyncData(async ({ signal }) => {
    const [result, categories, creditCards] = await Promise.all([
      dataService.transactions.getPage({
        page, pageSize: 50, month,
        type: filters.type === 'all' ? undefined : filters.type,
        categoryId: filters.category === 'all' ? undefined : filters.category,
        creditCardId: !filters.creditCard || filters.creditCard === 'all' ? undefined : filters.creditCard,
        search: filters.search?.trim() || undefined
      }, { signal }),
      dataService.categories.getAll({ signal }),
      dataService.creditCards.getAll({ signal })
    ])
    return { transactions: result.items, total: result.total, totalPages: result.totalPages, summary: result.summary, categories, creditCards }
  }, [page, month, filters.type, filters.category, filters.creditCard, filters.search])
  const transactions = data?.transactions ?? EMPTY_DATA.transactions
  const categories = data?.categories ?? EMPTY_DATA.categories
  const creditCards = data?.creditCards ?? EMPTY_CARDS
  const cardById = useMemo(() => new Map(creditCards.map(card => [card.id, card])), [creditCards])
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [isExportModalOpen, setIsExportModalOpen] = useState(false)
  const [exportingPdf, setExportingPdf] = useState(false)
  const [editingTransaction, setEditingTransaction] = useState(null)
  const [attachmentsTransaction, setAttachmentsTransaction] = useState(null)
  const [selectedIds, setSelectedIds] = useState(() => new Set())
  const [isBulkDeleting, setIsBulkDeleting] = useState(false)
  const [isImportingCsv, setIsImportingCsv] = useState(false)
  const [importCreditCardId, setImportCreditCardId] = useState('')
  const csvInputRef = useRef(null)
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false)
  const [receiptOpen, setReceiptOpen] = useState(false)
  const [receiptText, setReceiptText] = useState('')
  const [receiptPrefill, setReceiptPrefill] = useState(null)
  const receiptFields = useMemo(() => extractReceiptFields(receiptText), [receiptText])

  useEffect(() => {
    const refreshTransactions = () => { void reload() }
    window.addEventListener('nx-finance:transactions-updated', refreshTransactions)
    return () => window.removeEventListener('nx-finance:transactions-updated', refreshTransactions)
  }, [reload])

  const loadData = reload

  useEffect(() => {
    const handleCommand = (event) => {
      if (event.detail?.id !== 'new-transaction') return
      setEditingTransaction(null)
      setIsModalOpen(true)
    }
    window.addEventListener('monevo:command', handleCommand)
    return () => window.removeEventListener('monevo:command', handleCommand)
  }, [])

  // O mês vem do contexto global; o restante dos filtros é local.
  const effectiveFilters = useMemo(
    () => ({ ...filters, monthYear: month }),
    [filters, month]
  )

  // Centralized filter logic
  const filteredTransactions = useMemo(() => {
    return applyTransactionFilters(transactions, effectiveFilters, categories)
  }, [transactions, effectiveFilters, categories])

  const availableCategories = useMemo(() => {
    return getAvailableCategories(categories, filters.type)
  }, [categories, filters.type])

  const summary = useMemo(() => {
    if (data?.summary) return {
      income: Number(data.summary.income || 0),
      expense: Number(data.summary.expense || 0),
      investment: Number(data.summary.investment || 0),
      balance: Number(data.summary.income || 0) - Number(data.summary.expense || 0) - Number(data.summary.investment || 0)
    }
    const monthTransactions = transactions.filter(t => t.date.startsWith(month))
    return calculateTransactionSummary(monthTransactions)
  }, [data, transactions, month])

  const handleExportPdf = async () => {
    setExportingPdf(true)
    try {
      const baseFilters = {
        month,
        type: filters.type === 'all' ? undefined : filters.type,
        categoryId: filters.category === 'all' ? undefined : filters.category,
        creditCardId: !filters.creditCard || filters.creditCard === 'all' ? undefined : filters.creditCard,
        search: filters.search?.trim() || undefined,
        pageSize: 100
      }
      const firstPage = await dataService.transactions.getPage({ ...baseFilters, page: 1 })
      const allTransactions = [...firstPage.items]
      for (let nextPage = 2; nextPage <= firstPage.totalPages; nextPage += 1) {
        const result = await dataService.transactions.getPage({ ...baseFilters, page: nextPage })
        allTransactions.push(...result.items)
      }
      const reportTransactions = applyTransactionFilters(allTransactions, effectiveFilters, categories)
      const totals = calculateTransactionSummary(reportTransactions)
      const balance = totals.income - totals.expense - totals.investment
      const typeLabel = { income: 'Receita', expense: 'Despesa', investment: 'Investimento' }
      const categoryNameOf = transaction =>
        transaction.category?.name || categories.find(c => c.id === transaction.categoryId)?.name || 'Sem categoria'
      downloadPdfReport({
        title: 'Relatório de movimentações',
        subtitle: `NX Finance · ${formatMonthYear(month)} · gerado em ${new Date().toLocaleString('pt-BR')}`,
        summary: [
          { label: 'Lançamentos', value: String(reportTransactions.length) },
          { label: 'Receitas', value: formatCurrency(totals.income), tone: 'positive' },
          { label: 'Despesas', value: formatCurrency(totals.expense), tone: 'negative' },
          { label: 'Saldo', value: formatCurrency(balance), tone: balance < 0 ? 'negative' : 'positive' }
        ],
        table: {
          headers: [
            { label: 'Data', width: 66 },
            { label: 'Descrição', width: 176 },
            { label: 'Tipo', width: 92, align: 'center' },
            { label: 'Categoria', width: 92 },
            { label: 'Valor', width: 85, align: 'right' }
          ],
          rows: reportTransactions.map(transaction => {
            const tone = transaction.type === 'income' ? 'positive' : transaction.type === 'expense' ? 'negative' : 'investment'
            const sign = transaction.type === 'income' ? '+ ' : transaction.type === 'expense' ? '- ' : ''
            return [
              formatDate(transaction.date),
              transaction.description,
              { text: typeLabel[transaction.type] || transaction.type, align: 'center', tone },
              categoryNameOf(transaction),
              { text: `${sign}${formatCurrency(Number(transaction.amount))}`, align: 'right', tone, bold: true }
            ]
          })
        },
        filename: `nx-finance-movimentacoes-${month}.pdf`
      })
    } catch (exportError) {
      notify(exportError?.message || 'Não foi possível gerar o PDF.', { tone: 'error' })
    } finally { setExportingPdf(false) }
  }

  const activeFiltersCount = useMemo(() => {
    return hasActiveFilters(effectiveFilters)
  }, [effectiveFilters])

  const updateFilter = useCallback((key, value) => {
    if (key === 'monthYear') {
      setMonth(value)
      setPage(1)
      return
    }
    setFilters(prev => ({ ...prev, [key]: value }))
    setPage(1)
  }, [setMonth, setFilters])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setPage(1)
      setSelectedIds(new Set())
    }, 0)
    return () => window.clearTimeout(timer)
  }, [month])

  const handleClearSearch = useCallback(() => {
    setFilters(prev => ({ ...prev, search: '' }))
  }, [setFilters])

  const handleClearAllFilters = useCallback(() => {
    setFilters(prev => ({ ...resetFilters(prev), monthYear: month }))
  }, [month, setFilters])

  const handleSort = useCallback((field) => {
    setFilters(prev => {
      if (prev.sortBy === field) {
        return { ...prev, sortOrder: prev.sortOrder === 'asc' ? 'desc' : 'asc' }
      }
      return { ...prev, sortBy: field, sortOrder: 'desc' }
    })
  }, [setFilters])

  const getSortIcon = useCallback((field) => {
    if (filters.sortBy !== field) return '⇅'
    return filters.sortOrder === 'asc' ? '↑' : '↓'
  }, [filters.sortBy, filters.sortOrder])

  const handleInlineCategoryChange = async (transaction, newCategoryId) => {
    try {
      await dataService.transactions.update(transaction.id, {
        description: transaction.description,
        amount: Number(transaction.amount),
        type: transaction.type,
        date: transaction.date,
        categoryId: newCategoryId || null,
        creditCardId: transaction.creditCardId || null,
        recurringBillId: transaction.recurringBillId || null,
        recurringOccurrenceDate: transaction.recurringOccurrenceDate || null,
        investmentId: transaction.investmentId || null,
        notes: transaction.notes || ''
      })
      notify('Categoria atualizada.', { tone: 'success' })
      reload()
    } catch (err) {
      notify(err?.message || 'Não foi possível atualizar a categoria.', { tone: 'error' })
    }
  }

  const handleInlineCreditCardChange = async (transaction, newCreditCardId) => {
    try {
      await dataService.transactions.update(transaction.id, {
        description: transaction.description,
        amount: Number(transaction.amount),
        type: transaction.type,
        date: transaction.date,
        categoryId: transaction.categoryId || null,
        creditCardId: newCreditCardId || null,
        recurringBillId: transaction.recurringBillId || null,
        recurringOccurrenceDate: transaction.recurringOccurrenceDate || null,
        investmentId: transaction.investmentId || null,
        notes: transaction.notes || ''
      })
      const card = newCreditCardId ? cardById.get(newCreditCardId) : null
      notify(card ? `Compra vinculada à fatura do cartão ${card.name}.` : 'Compra retirada da fatura do cartão.', { tone: 'success' })
      reload()
    } catch (err) {
      notify(err?.message || 'Não foi possível atualizar o cartão.', { tone: 'error' })
    }
  }

  const toggleSelectRow = (id) => {
    setSelectedIds(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const toggleSelectAll = () => {
    if (selectedIds.size === filteredTransactions.length && filteredTransactions.length > 0) {
      setSelectedIds(new Set())
    } else {
      setSelectedIds(new Set(filteredTransactions.map(t => t.id)))
    }
  }

  const handleBulkDelete = async () => {
    if (selectedIds.size === 0 || isBulkDeleting) return
    const confirmed = await confirm({
      title: `Excluir ${selectedIds.size} movimentações?`,
      message: 'Esta ação removerá todas as movimentações selecionadas.',
      confirmLabel: 'Excluir selecionadas',
      cancelLabel: 'Cancelar',
      variant: 'danger'
    })
    if (!confirmed) return

    setIsBulkDeleting(true)
    try {
      for (const id of selectedIds) {
        await dataService.transactions.delete(id)
      }
      notify(`${selectedIds.size} movimentações excluídas.`, { tone: 'info' })
      setSelectedIds(new Set())
      reload()
    } catch (err) {
      notify(err?.message || 'Erro ao excluir movimentações.', { tone: 'error' })
    } finally {
      setIsBulkDeleting(false)
    }
  }

  const handleCsvFileChange = async (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file || isImportingCsv) return

    setIsImportingCsv(true)
    try {
      const text = await file.text()
      const rows = /\.ofx$/i.test(file.name) || /OFXHEADER|<OFX>/i.test(text)
        ? parseOfxStatement(text)
        : parseCsvStatement(text)
      const extension = /\.ofx$/i.test(file.name) || /OFXHEADER|<OFX>/i.test(text) ? 'OFX' : 'CSV'
      const seen = new Set(transactions.map(transaction => `${transaction.date}|${Number(transaction.amount).toFixed(2)}|${transaction.description.trim().toLowerCase()}`))
      let imported = 0
      let duplicates = 0
      const createdTransactions = []

      for (const row of rows) {
        const type = row.amount < 0 ? 'expense' : 'income'
        const fingerprint = `${row.date}|${Math.abs(row.amount).toFixed(2)}|${row.description.trim().toLowerCase()}`
        if (seen.has(fingerprint)) { duplicates += 1; continue }
        const defaultCat = categories.find(c => c.type === type)
        if (!defaultCat) continue

        const created = await dataService.transactions.create({
          description: row.description.slice(0, 100),
          amount: Math.abs(row.amount),
          type,
          categoryId: defaultCat.id,
          creditCardId: type === 'expense' ? importCreditCardId || null : null,
          date: row.date,
          notes: `Importado via ${extension}${row.reference ? ` · FITID ${row.reference}` : ''}`
        })
        seen.add(fingerprint)
        createdTransactions.push(created)
        imported += 1
      }

      const importMessage = imported > 0
        ? `${imported} movimentação(ões) importada(s) de ${extension}${duplicates ? `; ${duplicates} duplicada(s) ignorada(s)` : ''}.`
        : duplicates ? `${duplicates} movimentação(ões) duplicadas foram ignoradas.` : `Nenhuma linha válida encontrada no ${extension}.`
      if (createdTransactions.length) scheduleUndo(createdTransactions, importMessage)
      else notify(importMessage, { tone: 'warning' })
      if (imported > 0) reload()
    } catch (err) {
      notify(err?.message || 'Erro ao importar CSV.', { tone: 'error' })
    } finally {
      setIsImportingCsv(false)
    }
  }

  const handleOpenModal = (transaction = null) => {
    setReceiptPrefill(null)
    setEditingTransaction(transaction)
    setIsModalOpen(true)
  }

  const handleCloseModal = () => {
    setIsModalOpen(false)
    setEditingTransaction(null)
    setReceiptPrefill(null)
  }

  const handleDelete = async (transaction) => {
    const isRecurringExpense = Boolean(transaction.recurringBillId)
    const confirmed = await confirm(
      isRecurringExpense
        ? {
            title: 'Excluir despesa de conta recorrente?',
            message: 'Esta despesa foi gerada pelo pagamento de uma conta recorrente e será removida.',
            warning: 'A ocorrência voltará a ser marcada como pendente em Contas recorrentes.',
            confirmText: 'Excluir movimentação',
            variant: 'danger'
          }
        : {
            title: 'Excluir movimentação?',
            message: 'Esta movimentação será removida permanentemente do seu histórico.',
            warning: 'Os indicadores e relatórios do período serão recalculados.',
            confirmText: 'Excluir movimentação',
            variant: 'danger'
          }
    )

    if (confirmed) {
      try {
        await dataService.transactions.delete(transaction.id)
        loadData()
      } catch (deleteError) {
        notify(deleteError?.message || 'Não foi possível excluir a movimentação.', { tone: 'error' })
      }
    }
  }

  return (
    <div className="page-container transactions-page">
      <header className="page-header">
        <div className="page-header-content">
          <h1 className="page-header-title">Movimentações</h1>
          <p className="page-header-subtitle">Gerencie suas receitas, despesas e investimentos</p>
        </div>
        <div className="page-header-actions">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span className="filter-label">Período</span>
            <MonthSelector
              month={month}
              onChange={value => updateFilter('monthYear', value)}
              max={getCurrentMonthYear()}
              ariaLabel="Selecionar mês das movimentações"
              className="month-selector-popover-left"
            />
          </div>
          <input
            ref={csvInputRef}
            type="file"
            accept=".csv,.ofx,text/csv,application/x-ofx,application/ofx"
            style={{ display: 'none' }}
            onChange={handleCsvFileChange}
          />
          {creditCards.length > 0 && (
            <select
              className="form-select"
              style={{ width: 'auto', minWidth: '170px' }}
              value={importCreditCardId}
              onChange={event => setImportCreditCardId(event.target.value)}
              disabled={isImportingCsv}
              aria-label="Cartão das despesas importadas da planilha"
              title="Cartão ao qual as despesas importadas serão vinculadas (entram na fatura dele)"
            >
              <option value="">Planilha: despesas sem cartão</option>
              {creditCards.map(card => (
                <option key={card.id} value={card.id}>Planilha no cartão {getCardShortLabel(card)}</option>
              ))}
            </select>
          )}
          <Button
            variant="secondary"
            size="sm"
            onClick={() => csvInputRef.current?.click()}
            disabled={isImportingCsv}
            title="Importar planilha de movimentações (data, descrição e valor)"
          >
            <Upload size={15} aria-hidden="true" />
            {isImportingCsv ? 'Importando...' : 'Importar planilha'}
          </Button>
          <Button variant="secondary" size="sm" onClick={() => setReceiptOpen(true)}>
            <FileText size={15} aria-hidden="true" /> Ler recibo
          </Button>
          {selectedIds.size > 0 && (
            <Button
              variant="danger"
              size="sm"
              onClick={handleBulkDelete}
              disabled={isBulkDeleting}
            >
              <Trash2 size={15} aria-hidden="true" />
              Excluir ({selectedIds.size})
            </Button>
          )}
          <Button
            variant="secondary"
            size="sm"
            loading={exportingPdf}
            onClick={() => { void handleExportPdf() }}
            title="Baixar relatório em PDF"
          >
            <FileText size={15} aria-hidden="true" />
            Baixar PDF
          </Button>
          <Button variant="primary" onClick={() => handleOpenModal()} data-tour="new-transaction">
            Nova movimentação
          </Button>
        </div>
      </header>

      {error && <ErrorState message={error.message} onRetry={reload} />}

      {data && (
        <div className="summary-grid">
          <Card className="summary-card income">
            <p className="summary-card-label">Total de receitas</p>
            <p className="summary-card-value">{maskValue(formatCurrency(summary.income), hideValues)}</p>
          </Card>
          <Card className="summary-card expense">
            <p className="summary-card-label">Total de despesas</p>
            <p className="summary-card-value">{maskValue(formatCurrency(summary.expense), hideValues)}</p>
          </Card>
          <Card className="summary-card investment">
            <p className="summary-card-label">Total investido</p>
            <p className="summary-card-value">{maskValue(formatCurrency(summary.investment), hideValues)}</p>
          </Card>
        </div>
      )}

      <TransactionsSmartBar
        categories={categories}
        creditCards={creditCards}
        filters={filters}
        onApplyFilters={(nextFilters) => {
          setFilters((prev) => ({ ...prev, ...nextFilters }))
          setPage(1)
        }}
        onQuickCreate={async (payload) => {
          const created = payload.installments
            ? await dataService.transactions.createInstallments(payload.installments)
            : await dataService.transactions.create(payload)
          scheduleUndo(created, payload.installments ? 'Compra parcelada salva.' : 'Movimentação salva.')
          await reload()
        }}
        onNotify={notify}
      />

      <Card className="filters-bar">
        <div className="filters-row">
          <div className="filter-group filter-group-select">
            <label className="filter-label" htmlFor="transaction-type-filter">Tipo</label>
            <select
              id="transaction-type-filter"
              value={filters.type}
              onChange={(e) => updateFilter('type', e.target.value)}
              className="form-select"
            >
              {TRANSACTION_TYPES.map(t => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>

          <div className="filter-group filter-group-select">
            <label className="filter-label" htmlFor="transaction-category-filter">Categoria</label>
            <select
              id="transaction-category-filter"
              value={filters.category}
              onChange={(e) => updateFilter('category', e.target.value)}
              className="form-select"
            >
              <option value="all">Todas</option>
              {availableCategories.map(c => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="filter-group filter-group-select" data-tour="transaction-card-filter">
            <label className="filter-label" htmlFor="transaction-card-filter">Cartão</label>
            <select
              id="transaction-card-filter"
              value={filters.creditCard || 'all'}
              onChange={(e) => updateFilter('creditCard', e.target.value)}
              className="form-select"
            >
              <option value="all">Todos</option>
              <option value="none">Sem cartão</option>
              {creditCards.map(card => (
                <option key={card.id} value={card.id}>{getCardShortLabel(card)}</option>
              ))}
            </select>
          </div>

          <div className="filter-group filter-group-search">
            <label className="filter-label" htmlFor="transaction-search">Buscar</label>
            <div className="search-input">
              <Search
                className="search-input-icon"
                size={16}
                strokeWidth={2}
                aria-hidden="true"
              />
              <input
                id="transaction-search"
                type="search"
                placeholder="Buscar por descrição, observação ou categoria..."
                value={filters.search}
                onChange={(e) => updateFilter('search', e.target.value)}
                className="form-input"
              />
              {filters.search && (
                <button
                  type="button"
                  className="search-clear"
                  onClick={handleClearSearch}
                  aria-label="Limpar busca"
                >
                  <X size={14} strokeWidth={2} aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          <div className="filter-group filter-group-select" style={{ minWidth: '140px' }}>
            <label className="filter-label" htmlFor="transaction-sort">Ordenar</label>
            <select
              id="transaction-sort"
              value={`${filters.sortBy},${filters.sortOrder}`}
              onChange={(e) => {
                const [sortBy, sortOrder] = e.target.value.split(',')
                updateFilter('sortBy', sortBy)
                updateFilter('sortOrder', sortOrder)
              }}
              className="form-select"
            >
              {SORT_OPTIONS.map(opt => (
                <option key={`${opt.value},asc`} value={`${opt.value},asc`}>
                  {opt.label} ↑
                </option>
              ))}
              {SORT_OPTIONS.map(opt => (
                <option key={`${opt.value},desc`} value={`${opt.value},desc`}>
                  {opt.label} ↓
                </option>
              ))}
            </select>
          </div>

          <Button
            variant="ghost"
            size="sm"
            onClick={() => setShowAdvancedFilters(!showAdvancedFilters)}
            aria-expanded={showAdvancedFilters}
          >
            <SlidersHorizontal size={16} strokeWidth={2} aria-hidden="true" />
            Avançados
          </Button>

          <Button
            variant="secondary"
            size="sm"
            onClick={() => setIsExportModalOpen(true)}
            aria-haspopup="dialog"
          >
            <FileSpreadsheet size={16} strokeWidth={2} aria-hidden="true" />
            Exportar Excel
          </Button>
        </div>

        {showAdvancedFilters && (
          <div className="filters-row" style={{ marginTop: '12px', paddingTop: '12px', borderTop: '1px solid var(--color-border-primary)' }}>
            <div className="filter-group filter-group-select" style={{ minWidth: '160px' }}>
              <label className="filter-label" htmlFor="transaction-value-min">Valor mínimo</label>
              <input
                id="transaction-value-min"
                type="number"
                step="0.01"
                min="0"
                placeholder="Ex: 0"
                value={filters.valueRange?.min ?? ''}
                onChange={(e) => updateFilter('valueRange', { ...filters.valueRange, min: e.target.value })}
                className="form-input"
              />
            </div>
            <div className="filter-group filter-group-select" style={{ minWidth: '160px' }}>
              <label className="filter-label" htmlFor="transaction-value-max">Valor máximo</label>
              <input
                id="transaction-value-max"
                type="number"
                step="0.01"
                min="0"
                placeholder="Ex: 10000"
                value={filters.valueRange?.max ?? ''}
                onChange={(e) => updateFilter('valueRange', { ...filters.valueRange, max: e.target.value })}
                className="form-input"
              />
            </div>
            <div style={{ display: 'flex', alignItems: 'flex-end' }}>
              <Button variant="ghost" size="sm" onClick={handleClearAllFilters}>
                <Filter size={14} strokeWidth={2} aria-hidden="true" />
                Limpar filtros
              </Button>
            </div>
          </div>
        )}

        {activeFiltersCount && (
          <div className="active-filters-badge" style={{ marginTop: '8px' }}>
            <Badge variant="info" size="sm">
              <Filter size={12} strokeWidth={2} aria-hidden="true" />
              {typeof activeFiltersCount === 'number' ? activeFiltersCount : 'ativos'} filtro{typeof activeFiltersCount === 'number' && activeFiltersCount > 1 ? 's' : ''} ativo{typeof activeFiltersCount === 'number' && activeFiltersCount > 1 ? 's' : ''}
              <button
                type="button"
              className="badge-clear"
                onClick={handleClearAllFilters}
                aria-label="Limpar todos os filtros"
              >
                <X size={12} strokeWidth={2.5} aria-hidden="true" />
              </button>
            </Badge>
          </div>
        )}
      </Card>

      <section className="section">
        <div className="section-header">
          <h2 className="section-title">Histórico de movimentações ({data?.total ?? filteredTransactions.length})</h2>
        </div>

        {loading && !data ? (
          <TableSkeleton rows={6} columns={5} />
        ) : filteredTransactions.length === 0 ? (
          <Card className="empty-state">
            <div className="empty-state-icon" aria-hidden="true">
              <FileText size={28} strokeWidth={1.5} />
            </div>
            {transactions.length === 0 && categories.length === 0 ? (
              <>
                <h3 className="empty-state-title">Comece criando sua primeira categoria</h3>
                <p className="empty-state-description">
                  As categorias organizam suas receitas e despesas. Crie a primeira para registrar movimentações.
                </p>
                <Button variant="primary" onClick={() => onNavigate?.('categories')}>
                  Criar categoria
                </Button>
              </>
            ) : (
              <>
                <h3 className="empty-state-title">Nenhuma movimentação encontrada</h3>
                <p className="empty-state-description">
                  {transactions.length === 0
                    ? 'Comece adicionando sua primeira movimentação.'
                    : 'Tente ajustar os filtros ou o período selecionado.'}
                </p>
                <Button
            variant="secondary"
            size="sm"
            loading={exportingPdf}
            onClick={() => { void handleExportPdf() }}
            title="Baixar relatório em PDF"
          >
            <FileText size={15} aria-hidden="true" />
            Baixar PDF
          </Button>
          <Button variant="primary" onClick={() => handleOpenModal()}>
                  Adicionar movimentação
                </Button>
              </>
            )}
          </Card>
        ) : (
          <>
          <div className="table-container transaction-table-container" tabIndex={0} role="region" aria-label="Tabela com rolagem horizontal">
            <table className="table" role="table">
              <caption className="sr-only">Histórico de movimentações</caption>
              <thead>
                <tr>
                  <th scope="col" style={{ width: '36px' }}>
                    <input
                      type="checkbox"
                      aria-label="Selecionar todas as movimentações"
                      checked={filteredTransactions.length > 0 && selectedIds.size === filteredTransactions.length}
                      onChange={toggleSelectAll}
                    />
                  </th>
                  <th scope="col" aria-sort={filters.sortBy === 'date' ? (filters.sortOrder === 'asc' ? 'ascending' : 'descending') : 'none'}>
                    <button type="button" className="table-sort-button" onClick={() => handleSort('date')}>
                      Data <span aria-hidden="true">{getSortIcon('date')}</span>
                    </button>
                  </th>
                  <th scope="col" aria-sort={filters.sortBy === 'description' ? (filters.sortOrder === 'asc' ? 'ascending' : 'descending') : 'none'}>
                    <button type="button" className="table-sort-button" onClick={() => handleSort('description')}>
                    Descrição {getSortIcon('description')}
                    </button>
                  </th>
                  <th scope="col">Categoria</th>
                  <th scope="col">Tipo</th>
                  <th scope="col" aria-sort={filters.sortBy === 'amount' ? (filters.sortOrder === 'asc' ? 'ascending' : 'descending') : 'none'} style={{ textAlign: 'right' }}>
                    <button type="button" className="table-sort-button" onClick={() => handleSort('amount')}>
                      Valor <span aria-hidden="true">{getSortIcon('amount')}</span>
                    </button>
                  </th>
                  <th scope="col" style={{ width: '150px' }}>Ações</th>
                </tr>
              </thead>
              <tbody>
                {filteredTransactions.map((transaction) => {
                  return (
                    <tr key={transaction.id}>
                      <td>
                        <input
                          type="checkbox"
                          aria-label={`Selecionar ${transaction.description}`}
                          checked={selectedIds.has(transaction.id)}
                          onChange={() => toggleSelectRow(transaction.id)}
                        />
                      </td>
                      <td>{formatDate(transaction.date)}</td>
                      <td>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                          <span style={{ fontWeight: 500 }}>{transaction.description}</span>
                          {transaction.notes && (
                            <span style={{ fontSize: '12px', color: 'var(--color-text-tertiary)' }}>
                              {transaction.notes}
                            </span>
                          )}
                          {transaction.type === 'expense' && creditCards.length > 0 && (
                            <span className="transaction-card-inline">
                              <CreditCard size={13} aria-hidden="true" />
                              <select
                                className="form-select transaction-card-select"
                                value={transaction.creditCardId || ''}
                                onChange={(e) => handleInlineCreditCardChange(transaction, e.target.value)}
                                aria-label={`Cartão de ${transaction.description}`}
                                title="Cartão em que esta compra foi feita (entra na fatura dele)"
                              >
                                <option value="">Sem cartão</option>
                                {creditCards.map(card => (
                                  <option key={card.id} value={card.id}>{getCardShortLabel(card)}</option>
                                ))}
                              </select>
                            </span>
                          )}
                        </div>
                      </td>
                      <td>
                        <select
                          className="form-select"
                          style={{ padding: '4px 8px', fontSize: '12px', minWidth: '120px' }}
                          value={transaction.categoryId || ''}
                          onChange={(e) => handleInlineCategoryChange(transaction, e.target.value)}
                          aria-label={`Categoria de ${transaction.description}`}
                        >
                          <option value="">Sem categoria</option>
                          {categories
                            .filter(c => c.type === transaction.type)
                            .map(c => (
                              <option key={c.id} value={c.id}>{c.name}</option>
                            ))}
                        </select>
                      </td>
                      <td>
                        <TypeBadge type={transaction.type} />
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 600, fontSize: '15px' }}>
                        <span className={`transaction-value-${transaction.type}`}>
                          {transaction.type === 'income' ? '+' : transaction.type === 'expense' ? '-' : ''}
                          {maskValue(formatCurrency(transaction.amount), hideValues)}
                        </span>
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
                          <Button variant="ghost" size="sm" onClick={() => setAttachmentsTransaction(transaction)} aria-label={`Anexos de ${transaction.description}`} title="Anexar comprovante"><Paperclip size={16} aria-hidden="true" /></Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleOpenModal({ ...transaction, id: undefined })}
                            aria-label={`Duplicar movimentação ${transaction.description}`}
                            title="Duplicar"
                          >
                            <CopyStateIcon size={16} />
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleOpenModal(transaction)}
                            aria-label={`Editar movimentação ${transaction.description}`}
                          >
                            Editar
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleDelete(transaction)}
                            aria-label={`Excluir movimentação ${transaction.description}`}
                          >
                            Excluir
                          </Button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <div className="transactions-mobile-list" role="list" aria-label="Movimentações">
            {filteredTransactions.map(transaction => (
              <article className="transaction-mobile-card" role="listitem" key={`mobile-${transaction.id}`}>
                <div className="transaction-mobile-topline">
                  <label className="transaction-mobile-select">
                    <input
                      type="checkbox"
                      aria-label={`Selecionar ${transaction.description}`}
                      checked={selectedIds.has(transaction.id)}
                      onChange={() => toggleSelectRow(transaction.id)}
                    />
                    <span>{formatDate(transaction.date)}</span>
                  </label>
                  <strong className={`transaction-value-${transaction.type}`}>
                    {transaction.type === 'income' ? '+' : transaction.type === 'expense' ? '-' : ''}
                    {maskValue(formatCurrency(transaction.amount), hideValues)}
                  </strong>
                </div>
                <div className="transaction-mobile-description">
                  <strong>{transaction.description}</strong>
                  {transaction.notes && <span>{transaction.notes}</span>}
                </div>
                <div className="transaction-mobile-meta">
                  <label className="transaction-mobile-category">
                    <span>Categoria</span>
                    <select
                      className="form-select"
                      value={transaction.categoryId || ''}
                      onChange={event => handleInlineCategoryChange(transaction, event.target.value)}
                      aria-label={`Categoria de ${transaction.description}`}
                    >
                      <option value="">Sem categoria</option>
                      {categories.filter(category => category.type === transaction.type).map(category => (
                        <option key={category.id} value={category.id}>{category.name}</option>
                      ))}
                    </select>
                  </label>
                  <TypeBadge type={transaction.type} />
                  {transaction.type === 'expense' && creditCards.length > 0 && (
                    <label className="transaction-mobile-category">
                      <span>Cartão</span>
                      <select
                        className="form-select"
                        value={transaction.creditCardId || ''}
                        onChange={event => handleInlineCreditCardChange(transaction, event.target.value)}
                        aria-label={`Cartão de ${transaction.description}`}
                      >
                        <option value="">Sem cartão</option>
                        {creditCards.map(card => (
                          <option key={card.id} value={card.id}>{getCardShortLabel(card)}</option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>
                <div className="transaction-mobile-actions">
                  <Button variant="ghost" size="sm" onClick={() => setAttachmentsTransaction(transaction)} aria-label={`Anexos de ${transaction.description}`}><Paperclip size={15} aria-hidden="true" /> Anexos</Button>
                  <Button variant="ghost" size="sm" onClick={() => handleOpenModal({ ...transaction, id: undefined })} aria-label={`Duplicar movimentação ${transaction.description}`}>Duplicar</Button>
                  <Button variant="ghost" size="sm" onClick={() => handleOpenModal(transaction)} aria-label={`Editar movimentação ${transaction.description}`}>Editar</Button>
                  <Button variant="ghost" size="sm" onClick={() => handleDelete(transaction)} aria-label={`Excluir movimentação ${transaction.description}`}>Excluir</Button>
                </div>
              </article>
            ))}
          </div>
          </>
        )}
        {Number(data?.totalPages) > 1 && (
          <nav aria-label="Páginas de movimentações" className="pagination-controls" style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 12, padding: 16 }}>
            <Button variant="secondary" size="sm" disabled={page <= 1 || loading} onClick={() => { setSelectedIds(new Set()); setPage(value => value - 1) }}>Anterior</Button>
            <span aria-live="polite">Página {page} de {data.totalPages}</span>
            <Button variant="secondary" size="sm" disabled={page >= data.totalPages || loading} onClick={() => { setSelectedIds(new Set()); setPage(value => value + 1) }}>Próxima</Button>
          </nav>
        )}
      </section>

      <TransactionFormModal
        key={`${isModalOpen ? 'open' : 'closed'}-${editingTransaction?.id || 'new'}`}
        isOpen={isModalOpen}
        onClose={handleCloseModal}
        onNavigateToCards={() => { handleCloseModal(); onNavigate?.('credit-card-invoices') }}
        transaction={editingTransaction}
        initialValues={editingTransaction ? null : receiptPrefill}
        onSaved={(saved, created, wasCreated) => {
          if (saved?.date) setMonth(saved.date.slice(0, 7))
          if (wasCreated) scheduleUndo(created, created.length > 1 ? 'Compra parcelada salva.' : 'Movimentação salva.')
          setReceiptPrefill(null)
          loadData()
        }}
      />

      <Modal isOpen={receiptOpen} onClose={() => setReceiptOpen(false)} title="Preencher pelo recibo" size="md">
        <div style={{ display: 'grid', gap: '14px' }}>
          <p className="form-hint" style={{ margin: 0 }}>
            Cole o texto reconhecido do recibo ou de um PDF. Revise os campos no formulário antes de salvar.
          </p>
          <label style={{ display: 'grid', gap: '6px' }}>
            <span className="form-label">Texto do recibo</span>
            <textarea
              className="form-textarea"
              rows={8}
              value={receiptText}
              onChange={event => setReceiptText(event.target.value)}
              placeholder={'Ex.: Mercado Central\nData: 30/12/2026\nTotal a pagar R$ 58,34'}
            />
          </label>
          <label style={{ display: 'grid', gap: '6px' }}>
            <span className="form-label">Ou carregar um arquivo de texto</span>
            <input
              className="form-input"
              type="file"
              accept=".txt,text/plain"
              onChange={async event => {
                const file = event.target.files?.[0]
                event.target.value = ''
                if (file) setReceiptText(await file.text())
              }}
            />
          </label>
          <Card style={{ padding: '12px 14px', display: 'grid', gap: '6px' }}>
            <strong>Prévia encontrada</strong>
            <span>Estabelecimento: {receiptFields.merchant || 'não identificado'}</span>
            <span>Valor: {receiptFields.amount ? formatCurrency(receiptFields.amount) : 'não identificado'}</span>
            <span>Data: {receiptFields.date ? formatDate(receiptFields.date) : 'não identificada'}</span>
          </Card>
          <div className="card-footer">
            <Button variant="secondary" onClick={() => setReceiptOpen(false)}>Cancelar</Button>
            <Button
              variant="primary"
              disabled={!receiptFields.amount}
              onClick={() => {
                const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date())
                setEditingTransaction(null)
                setReceiptPrefill({
                  description: receiptFields.merchant || 'Compra via recibo',
                  amount: String(receiptFields.amount),
                  date: receiptFields.date || today,
                  type: 'expense',
                  categoryId: ''
                })
                setReceiptOpen(false)
                setIsModalOpen(true)
              }}
            >
              Revisar lançamento
            </Button>
          </div>
        </div>
      </Modal>

      {attachmentsTransaction && <TransactionAttachmentsModal transaction={attachmentsTransaction} onClose={() => setAttachmentsTransaction(null)} />}

      <ExcelExportModal
        isOpen={isExportModalOpen}
        onClose={() => setIsExportModalOpen(false)}
        initialMonthYear={month}
        transactions={transactions}
        categories={categories}
      />
    </div>
  )
}

export default Transactions
