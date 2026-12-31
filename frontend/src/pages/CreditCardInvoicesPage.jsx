import { useEffect, useMemo, useState } from 'react'
import { CreditCard, RefreshCw, Plus, ShoppingCart, FileText, Pencil } from 'lucide-react'
import { apiClient } from '../services/api/apiClient'
import { dataService } from '../services/dataService'
import { useAsyncData } from '../hooks/useAsyncData'
import { Button, Card, ErrorState, Input, Modal, useFeedback } from '../components/common'
import CreditCardInvoices from '../components/settings/CreditCardInvoices'
import CreditCardStatementImportModal from '../components/settings/CreditCardStatementImportModal'
import { useTransactionUndo } from '../context/transactionUndoContext'
import { TransactionFormModal } from '../components/transactions/TransactionFormModal'
import { getCardShortLabel, getInvoicePeriodLabel, summarizeInvoices } from '../services/creditCardInvoices'
import MonthSelector from '../components/dashboard/MonthSelector'
import '../App.css'

const FILTERS = [
  { id: 'all', label: 'Todas' },
  { id: 'open', label: 'Abertas' },
  { id: 'closed', label: 'Fechadas' },
  { id: 'paid', label: 'Pagas' }
]
const EMPTY_LIST = []
const EMPTY_CARD_DRAFT = { name: '', brand: '', lastFour: '', creditLimit: '', closingDay: '1', dueDay: '10' }

function monthIndex(value) {
  const match = /^(\d{4})-(\d{2})$/.exec(value || '')
  return match ? Number(match[1]) * 12 + Number(match[2]) - 1 : null
}

function shiftMonth(value, amount) {
  const index = monthIndex(value) + amount
  return `${Math.floor(index / 12)}-${String(index % 12 + 1).padStart(2, '0')}`
}

function currentMonth() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit' }).format(new Date())
}

function money(value) {
  return Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

function dateLabel(value) {
  return value ? new Date(`${value}T12:00:00`).toLocaleDateString('pt-BR') : '—'
}

export default function CreditCardInvoicesPage({ onNavigate }) {
  const { confirm, notify } = useFeedback()
  const scheduleUndo = useTransactionUndo()
  const [status, setStatus] = useState('all')
  const [cardFilter, setCardFilter] = useState('all')
  // Padrão: só o ciclo atual (a fatura que fecha neste mês e a aberta que
  // fecha no próximo); meses anteriores só ampliando De/Até.
  const [from, setFrom] = useState(() => currentMonth())
  const [to, setTo] = useState(() => shiftMonth(currentMonth(), 1))
  const [showCardForm, setShowCardForm] = useState(false)
  const [editingCardId, setEditingCardId] = useState(null)
  const [cardDraft, setCardDraft] = useState(EMPTY_CARD_DRAFT)
  const [savingCard, setSavingCard] = useState(false)
  const [purchaseOpen, setPurchaseOpen] = useState(false)
  const [purchaseCardId, setPurchaseCardId] = useState('')
  const [paymentModal, setPaymentModal] = useState(null)
  const [paymentAmountInput, setPaymentAmountInput] = useState('')
  const [submittingPayment, setSubmittingPayment] = useState(false)
  const [showStatementImport, setShowStatementImport] = useState(false)
  const [importingStatement, setImportingStatement] = useState(false)
  const periodTooWide = monthIndex(to) - monthIndex(from) > 36
  const { data, loading, error, reload } = useAsyncData(async ({ signal }) => {
    if (periodTooWide) throw new Error('O intervalo máximo para consulta é de 37 meses.')
    const [invoices, cards, allTransactions] = await Promise.all([
      apiClient.get(`/credit-cards/invoices?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`, { signal }),
      apiClient.get('/credit-cards', { signal }),
      dataService.transactions.getAll({ signal })
    ])
    const paidByKey = new Map()
    for (const tx of Array.isArray(allTransactions) ? allTransactions : []) {
      const desc = String(tx?.description || '')
      if (!desc.startsWith('Pagamento parcial fatura ')) continue
      paidByKey.set(desc, (paidByKey.get(desc) || 0) + Math.abs(Number(tx.amount) || 0))
    }
    const enrichedInvoices = (Array.isArray(invoices) ? invoices : []).map(inv => {
      const key = `Pagamento parcial fatura ${inv.cardName} (${inv.periodEnd})`
      const partialPaid = Math.round((paidByKey.get(key) || 0) * 100) / 100
      const total = Math.round((Number(inv.total) || 0) * 100) / 100
      const remainingAmount = Math.max(Math.round((total - partialPaid) * 100) / 100, 0)
      return {
        ...inv,
        partialPaid,
        remainingAmount
      }
    })
    return {
      invoices: enrichedInvoices,
      cards: Array.isArray(cards) ? cards : []
    }
  }, [from, to])

  useEffect(() => {
    const refreshTransactions = () => { void reload() }
    window.addEventListener('nx-finance:transactions-updated', refreshTransactions)
    return () => window.removeEventListener('nx-finance:transactions-updated', refreshTransactions)
  }, [reload])

  const invoices = data?.invoices || EMPTY_LIST
  const cards = data?.cards || EMPTY_LIST
  const summary = useMemo(() => summarizeInvoices(invoices), [invoices])
  const byCard = useMemo(() => cardFilter === 'all' ? invoices : invoices.filter(invoice => invoice.creditCardId === cardFilter), [invoices, cardFilter])
  const visible = useMemo(() => status === 'all' ? byCard : byCard.filter(invoice => invoice.status === status), [byCard, status])
  const openInvoiceByCard = useMemo(() => {
    const map = new Map()
    for (const invoice of invoices) if (invoice.status === 'open') map.set(invoice.creditCardId, invoice)
    return map
  }, [invoices])

  const togglePaid = async invoice => {
    const paid = invoice.status !== 'paid'
    if (paid) {
      const currentDue = invoice.partialPaid > 0 ? invoice.remainingAmount : invoice.total
      setPaymentModal(invoice)
      setPaymentAmountInput(Number(currentDue || 0).toFixed(2))
      return
    }
    try {
      await apiClient.patch(`/credit-cards/invoices/${invoice.creditCardId}/${invoice.periodEnd}/payment`, { paid: false })
      await reload()
      window.dispatchEvent(new CustomEvent('nx-finance:invoice-payments-updated'))
      notify('Fatura voltou para pendente.')
    } catch (requestError) { notify(requestError.message, { tone: 'error' }) }
  }

  const confirmInvoicePayment = async event => {
    event.preventDefault()
    if (!paymentModal) return
    const total = Number(paymentModal.total) || 0
    const dueNow = paymentModal.partialPaid > 0 ? Number(paymentModal.remainingAmount) : total
    const parsedAmount = Number(String(paymentAmountInput).replace(',', '.'))
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      notify('Informe um valor válido maior que zero.', { tone: 'error' })
      return
    }
    const payingNow = Math.min(Math.round(parsedAmount * 100) / 100, dueNow)
    const remaining = Math.max(Math.round((dueNow - payingNow) * 100) / 100, 0)

    setSubmittingPayment(true)
    try {
      const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date())
      if (remaining > 0) {
        const created = await dataService.transactions.create({
          description: `Pagamento parcial fatura ${paymentModal.cardName} (${paymentModal.periodEnd})`,
          amount: payingNow,
          type: 'expense',
          date: today,
          categoryId: null,
          creditCardId: null,
          notes: `Restante da fatura: ${money(remaining)}`
        })
        scheduleUndo(created, `Pagamento parcial lançado: ${money(payingNow)}. Restam ${money(remaining)} na fatura.`)
      } else {
        await apiClient.patch(`/credit-cards/invoices/${paymentModal.creditCardId}/${paymentModal.periodEnd}/payment`, { paid: true })
        notify('Fatura marcada como paga.')
      }
      setPaymentModal(null)
      await reload()
      window.dispatchEvent(new CustomEvent('nx-finance:invoice-payments-updated'))
    } catch (requestError) {
      notify(requestError.message || 'Não foi possível registrar o pagamento.', { tone: 'error' })
    } finally {
      setSubmittingPayment(false)
    }
  }

  const deleteInvoice = async invoice => {
    const confirmed = await confirm({
      title: 'Excluir fatura e compras?',
      message: `Isso apagará permanentemente ${invoice.transactions.length} ${invoice.transactions.length === 1 ? 'movimentação deste ciclo' : 'movimentações deste ciclo'} de ${invoice.cardName}. Elas também sairão de Contas futuras.`,
      confirmText: 'Excluir fatura e compras',
      cancelText: 'Cancelar',
      variant: 'danger'
    })
    if (!confirmed) return
    try {
      await apiClient.delete(`/credit-cards/invoices/${invoice.creditCardId}/${invoice.periodEnd}`)
      await reload()
      window.dispatchEvent(new CustomEvent('nx-finance:invoice-payments-updated'))
      notify('Fatura e compras excluídas.')
    } catch (requestError) { notify(requestError.message || 'Não foi possível excluir a fatura.', { tone: 'error' }) }
  }

  const submitCard = async event => {
    event.preventDefault()
    const isEditing = Boolean(editingCardId)
    setSavingCard(true)
    try {
      const payload = {
        name: cardDraft.name.trim(),
        brand: cardDraft.brand.trim() || null,
        lastFour: cardDraft.lastFour || null,
        creditLimit: cardDraft.creditLimit === '' ? null : Number(cardDraft.creditLimit),
        closingDay: Number(cardDraft.closingDay),
        dueDay: Number(cardDraft.dueDay)
      }
      if (editingCardId) await apiClient.put(`/credit-cards/${editingCardId}`, payload)
      else await apiClient.post('/credit-cards', payload)
      setCardDraft(EMPTY_CARD_DRAFT)
      setEditingCardId(null)
      setShowCardForm(false)
      notify(isEditing ? 'Cartão atualizado.' : 'Cartão cadastrado. Agora escolha-o em “Foi no cartão?” ao lançar uma compra para ela cair na fatura.')
      await reload()
    } catch (requestError) {
      notify(requestError.message || 'Não foi possível cadastrar o cartão.', { tone: 'error' })
    } finally { setSavingCard(false) }
  }

  const editCard = card => {
    setEditingCardId(card.id)
    setCardDraft({ name: card.name || '', brand: card.brand || '', lastFour: card.lastFour || '', creditLimit: card.creditLimit == null ? '' : String(card.creditLimit), closingDay: String(card.closingDay), dueDay: String(card.dueDay) })
    setShowCardForm(true)
  }

  const openPurchase = (cardId = '') => {
    setPurchaseCardId(cardId || cards[0]?.id || '')
    setPurchaseOpen(true)
  }

  const importStatementItems = async ({ cardId, bank, items }) => {
    if (!cardId || !items?.length || importingStatement) return
    setImportingStatement(true)
    try {
      const sortedDates = items.map(item => item.date).sort()
      const fromMonth = sortedDates[0].slice(0, 7)
      const toMonth = sortedDates.at(-1).slice(0, 7)
      const existing = await dataService.transactions.getRange(fromMonth, toMonth)
      const normalize = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLocaleLowerCase('pt-BR')
      const seen = new Set(existing
        .filter(transaction => transaction.creditCardId === cardId)
        .map(transaction => `${transaction.date}|${Math.round(Number(transaction.amount) * 100)}|${normalize(transaction.description)}`))
      let imported = 0
      let duplicates = 0
      const createdTransactions = []
      for (const item of items) {
        const key = `${item.date}|${Math.round(Number(item.amount) * 100)}|${normalize(item.description)}`
        if (seen.has(key)) { duplicates += 1; continue }
        const created = await dataService.transactions.create({
          description: item.description.slice(0, 100),
          amount: item.amount,
          date: item.date,
          type: 'expense',
          categoryId: null,
          creditCardId: cardId,
          notes: `Importado da fatura ${bank}`
        })
        createdTransactions.push(created)
        seen.add(key)
        imported += 1
      }
      setShowStatementImport(false)
      await reload()
      window.dispatchEvent(new CustomEvent('nx-finance:transactions-updated'))
      const importMessage = imported
        ? `${imported} compra(s) importada(s)${duplicates ? `; ${duplicates} duplicada(s) ignorada(s)` : ''}.`
        : `${duplicates} compra(s) já existiam; nenhuma foi duplicada.`
      if (createdTransactions.length) scheduleUndo(createdTransactions, importMessage)
      else notify(importMessage, { tone: 'info' })
    } catch (error) {
      notify(error?.message || 'Não foi possível importar as compras da fatura.', { tone: 'error' })
    } finally {
      setImportingStatement(false)
    }
  }

  const clearFilters = () => {
    setStatus('all')
    setCardFilter('all')
    setFrom(currentMonth())
    setTo(shiftMonth(currentMonth(), 1))
  }

  const nextDue = summary.nextDueInvoice

  return (
    <section className="section invoice-page">
      <header className="page-header invoice-page-header">
        <div className="page-header-content">
          <h1 className="page-header-title">Faturas de cartões</h1>
          <p className="page-header-subtitle">Compras agrupadas por cartão e ciclo.</p>
        </div>
        <div className="page-header-actions invoice-page-actions">
          <Button variant="secondary" onClick={() => void reload()} loading={loading}><RefreshCw size={16} aria-hidden="true" /> Atualizar</Button>
          <Button variant="secondary" onClick={() => setShowStatementImport(true)} disabled={!cards.length || importingStatement}>
            <FileText size={16} aria-hidden="true" /> Importar fatura
          </Button>
          <Button variant="secondary" onClick={() => setShowCardForm(open => !open)} aria-expanded={showCardForm}><Plus size={16} aria-hidden="true" /> Cadastrar cartão</Button>
          <Button variant="primary" onClick={() => openPurchase()} disabled={loading || cards.length === 0} data-tour="invoice-new-purchase" title={cards.length === 0 ? 'Cadastre um cartão antes de lançar uma compra nele' : 'Lançar uma despesa já vinculada a um cartão'}>
            <ShoppingCart size={16} aria-hidden="true" /> Nova compra no cartão
          </Button>
        </div>
      </header>

      {showCardForm && (
        <Card className="invoice-page-card">
          <form onSubmit={submitCard} className="invoice-card-form">
            <div className="invoice-card-form-head">
              <span className="invoice-card-form-icon" aria-hidden="true"><CreditCard size={20} /></span>
              <div>
                <h2 className="invoice-section-title">{editingCardId ? 'Editar cartão' : 'Novo cartão'}</h2>
                <p className="form-hint" style={{ margin: 0 }}>
                  O dia de fechamento decide em qual fatura cada compra cai. Não informe o número completo nem o CVV.
                </p>
              </div>
            </div>
            <div className="invoice-card-form-grid">
              <Input label="Nome" required value={cardDraft.name} onChange={e => setCardDraft({ ...cardDraft, name: e.target.value })} placeholder="Ex.: Nubank" name="invoice-card-name" />
              <Input label="Últimos 4 dígitos (opcional)" inputMode="numeric" maxLength={4} value={cardDraft.lastFour} onChange={e => setCardDraft({ ...cardDraft, lastFour: e.target.value.replace(/\D/g, '').slice(0, 4) })} name="invoice-card-last-four" />
              <Input label="Bandeira (opcional)" value={cardDraft.brand} onChange={e => setCardDraft({ ...cardDraft, brand: e.target.value })} placeholder="Ex.: Visa" name="invoice-card-brand" />
              <Input label="Limite (R$, opcional)" type="number" min="0" step="0.01" value={cardDraft.creditLimit} onChange={e => setCardDraft({ ...cardDraft, creditLimit: e.target.value })} name="invoice-card-limit" />
              <Input label="Fecha no dia" type="number" min="1" max="31" required value={cardDraft.closingDay} onChange={e => setCardDraft({ ...cardDraft, closingDay: e.target.value })} name="invoice-card-closing-day" />
              <Input label="Vence no dia" type="number" min="1" max="31" required value={cardDraft.dueDay} onChange={e => setCardDraft({ ...cardDraft, dueDay: e.target.value })} name="invoice-card-due-day" />
            </div>
            {cardDraft.name.trim() && (
              <p className="invoice-card-form-preview" role="status">
                <CreditCard size={15} aria-hidden="true" />
                {getCardShortLabel(cardDraft)} · fecha dia {cardDraft.closingDay || '—'} · vence dia {cardDraft.dueDay || '—'}
              </p>
            )}
            <div className="invoice-card-form-actions">
              <Button variant="secondary" type="button" onClick={() => { setShowCardForm(false); setEditingCardId(null); setCardDraft(EMPTY_CARD_DRAFT) }}>Cancelar</Button>
              <Button variant="primary" type="submit" loading={savingCard}>{editingCardId ? 'Salvar alterações' : 'Salvar cartão'}</Button>
            </div>
          </form>
        </Card>
      )}

      {!loading && !error && cards.length === 0 && (
        <Card className="invoice-page-card invoice-how-it-works">
          <h2 className="invoice-section-title">Como as faturas funcionam aqui</h2>
          <ol className="invoice-steps">
            <li>
              <span className="invoice-step-icon" aria-hidden="true"><CreditCard size={17} /></span>
              <strong>Cadastre o cartão</strong>
              <span>Informe o dia em que ele fecha e o dia em que vence.</span>
            </li>
            <li>
              <span className="invoice-step-icon" aria-hidden="true"><ShoppingCart size={17} /></span>
              <strong>Lance a compra escolhendo o cartão</strong>
              <span>Em Movimentações, ao criar uma despesa, responda “Foi no cartão?” escolhendo o cartão. Você também pode vincular depois, na própria lista de movimentações.</span>
            </li>
            <li>
              <span className="invoice-step-icon" aria-hidden="true"><FileText size={17} /></span>
              <strong>A fatura se monta sozinha</strong>
              <span>A compra cai no ciclo correspondente. Quando a fatura fechar, marque como paga ao quitar — ou baixe em PDF.</span>
            </li>
          </ol>
          <Button variant="primary" onClick={() => setShowCardForm(true)}><Plus size={16} aria-hidden="true" /> Cadastrar meu primeiro cartão</Button>
        </Card>
      )}

      {cards.length > 0 && (
        <div className="invoice-cards-grid" aria-label="Seus cartões">
          {cards.map(card => {
            const openInvoice = openInvoiceByCard.get(card.id)
            const limit = card.creditLimit == null ? null : Number(card.creditLimit)
            const usage = limit && openInvoice ? Math.min(100, Math.max(0, (Number(openInvoice.total) / limit) * 100)) : null
            return (
              <article key={card.id} className="invoice-card-tile">
                <div className="invoice-card-tile-head">
                  <strong title={getCardShortLabel(card)}>{getCardShortLabel(card)}</strong>
                  {card.brand && <span className="invoice-card-brand-chip">{card.brand}</span>}
                </div>
                <p className="invoice-card-tile-meta">
                  Fecha dia {card.closingDay} · vence dia {card.dueDay}
                  {limit != null && <><br />Limite {money(limit)}</>}
                </p>
                {openInvoice ? (
                  <div className="invoice-card-tile-open">
                    <span className="invoice-card-tile-open-label">Fatura aberta</span>
                    <strong className="invoice-card-tile-open-value">{money(openInvoice.total)}</strong>
                    <span className="invoice-card-tile-open-meta">
                      {openInvoice.transactions.length} {openInvoice.transactions.length === 1 ? 'compra' : 'compras'} · fecha {dateLabel(openInvoice.periodEnd)}
                    </span>
                  </div>
                ) : (
                  <p className="invoice-card-tile-empty">Sem compras no ciclo aberto</p>
                )}
                {usage != null && (
                  <div className="invoice-card-usage" role="img" aria-label={`${Math.round(usage)}% do limite usado na fatura aberta`}>
                    <span style={{ width: `${usage}%` }} />
                  </div>
                )}
                <div className="invoice-card-tile-actions">
                  <Button variant="secondary" size="sm" onClick={() => openPurchase(card.id)}>
                    <ShoppingCart size={14} aria-hidden="true" /> Nova compra neste cartão
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => editCard(card)} aria-label={`Editar cartão ${card.name}`} title="Editar cartão"><Pencil size={14} aria-hidden="true" /><span className="sr-only">Editar cartão</span></Button>
                </div>
              </article>
            )
          })}
        </div>
      )}

      {invoices.length > 0 && (
        <div className="summary-grid invoice-summary-grid">
          <Card className="summary-card">
            <p className="summary-card-label">Em aberto agora</p>
            <p className="summary-card-value">{money(summary.open.total)}</p>
            <p className="form-hint">{summary.open.count} {summary.open.count === 1 ? 'fatura aberta' : 'faturas abertas'}</p>
          </Card>
          <Card className="summary-card">
            <p className="summary-card-label">Fechadas para pagar</p>
            <p className="summary-card-value">{money(summary.closed.total)}</p>
            <p className="form-hint">{nextDue && nextDue.status === 'closed' ? `Próxima vence ${dateLabel(nextDue.dueDate)} (${nextDue.cardName})` : 'Nada vencendo'}</p>
          </Card>
          <Card className="summary-card">
            <p className="summary-card-label">Pagas no período</p>
            <p className="summary-card-value">{money(summary.paid.total)}</p>
            <p className="form-hint">{summary.paid.count} {summary.paid.count === 1 ? 'fatura' : 'faturas'}</p>
          </Card>
        </div>
      )}

      <Card className="invoice-page-card">
        <nav className="invoice-status-tabs" aria-label="Filtrar faturas">
          {FILTERS.map(filter => <button type="button" key={filter.id} className={status === filter.id ? 'invoice-status-tab active' : 'invoice-status-tab'} aria-pressed={status === filter.id} onClick={() => setStatus(filter.id)}>
            {filter.label}<span>{filter.id === 'all' ? byCard.length : byCard.filter(invoice => invoice.status === filter.id).length}</span>
          </button>)}
        </nav>
        <div className="invoice-period-filter">
          <div className="invoice-period-field"><span>De</span><MonthSelector month={from} onChange={setFrom} max={to} ariaLabel="Mês inicial das faturas" className="month-selector-popover-left" /></div>
          <div className="invoice-period-field"><span>Até</span><MonthSelector month={to} onChange={setTo} min={from} ariaLabel="Mês final das faturas" className="month-selector-popover-left" /></div>
          {cards.length > 1 && (
            <label htmlFor="invoice-card-filter">Cartão
              <select id="invoice-card-filter" className="form-select" value={cardFilter} onChange={event => setCardFilter(event.target.value)}>
                <option value="all">Todos</option>
                {cards.map(card => <option key={card.id} value={card.id}>{getCardShortLabel(card)}</option>)}
              </select>
            </label>
          )}
        </div>
        {error ? <ErrorState message={error.message} onRetry={() => void reload()} /> : visible.length > 0 || loading ? (
          <CreditCardInvoices invoices={visible} loading={loading} onTogglePaid={togglePaid} onDelete={deleteInvoice} />
        ) : invoices.length === 0 && cards.length > 0 ? (
          <div className="invoice-empty" role="status">
            <CreditCard size={28} aria-hidden="true" />
            <h2>Nenhuma compra no cartão neste período</h2>
            <p>
              Para uma despesa aparecer aqui, ela precisa estar vinculada a um cartão: ao lançá-la em
              Movimentações, escolha o cartão em “Foi no cartão?” — ou vincule depois, na lista,
              usando o seletor de cartão ao lado da descrição.
            </p>
            <div className="invoice-empty-actions">
              <Button variant="primary" onClick={() => openPurchase()}><ShoppingCart size={16} aria-hidden="true" /> Lançar compra no cartão</Button>
              <Button variant="secondary" onClick={() => onNavigate?.('transactions')}>Ver movimentações</Button>
            </div>
          </div>
        ) : (
          <div className="invoice-empty" role="status">
            <CreditCard size={28} aria-hidden="true" />
            <h2>Nenhuma fatura com estes filtros</h2>
            <p>Ajuste o período, o cartão ou o estado da fatura para ver outros ciclos.</p>
            <Button variant="secondary" onClick={clearFilters}>Limpar filtros</Button>
          </div>
        )}
      </Card>

      <TransactionFormModal
        key={`${purchaseOpen ? 'open' : 'closed'}-${purchaseCardId}`}
        isOpen={purchaseOpen}
        onClose={() => setPurchaseOpen(false)}
        defaultType="expense"
        defaultCreditCardId={purchaseCardId}
        onSaved={async (saved, created, wasCreated) => {
          setPurchaseOpen(false)
          if (wasCreated) scheduleUndo(created, created.length > 1 ? 'Compra parcelada salva.' : 'Compra no cartão salva.')
          await reload()
        }}
      />

      <Modal
        isOpen={Boolean(paymentModal)}
        onClose={() => { if (!submittingPayment) setPaymentModal(null) }}
        title="Pagar fatura"
        size="sm"
      >
        {paymentModal && (() => {
          const total = Number(paymentModal.total) || 0
          const parsed = Number(String(paymentAmountInput).replace(',', '.'))
          const valid = Number.isFinite(parsed) && parsed > 0
          const payingNow = valid ? Math.min(Math.round(parsed * 100) / 100, total) : 0
          const remaining = Math.max(Math.round((total - payingNow) * 100) / 100, 0)
          return (
            <form onSubmit={confirmInvoicePayment} noValidate style={{ display: 'grid', gap: '12px' }}>
              <p className="form-hint" style={{ margin: 0 }}>
                <strong>{paymentModal.cardName}</strong> — {getInvoicePeriodLabel(paymentModal)} · vence {dateLabel(paymentModal.dueDate)}.
              </p>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.9rem' }}>
                <span style={{ color: 'var(--color-text-secondary)' }}>Total da fatura</span>
                <strong>{money(total)}</strong>
              </div>
              <Input
                label="Valor a pagar agora (R$)"
                type="number"
                step="0.01"
                min="0.01"
                max={total}
                value={paymentAmountInput}
                onChange={(e) => setPaymentAmountInput(e.target.value)}
                required
              />
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.9rem', padding: '10px 12px', borderRadius: '8px', background: 'var(--color-bg-secondary)' }}>
                <span style={{ color: 'var(--color-text-secondary)' }}>Restante após pagamento</span>
                <strong style={{ color: remaining > 0 ? 'var(--color-warning)' : 'var(--color-success)' }}>
                  {money(remaining)}
                </strong>
              </div>
              {remaining > 0 && (
                <p className="form-hint" style={{ margin: 0 }}>
                  Será lançada uma despesa de <strong>{money(payingNow)}</strong> em Movimentações descontando do saldo do mês.
                </p>
              )}
              <div className="card-footer">
                <Button variant="secondary" type="button" onClick={() => setPaymentModal(null)} disabled={submittingPayment}>
                  Cancelar
                </Button>
                <Button variant="primary" type="submit" loading={submittingPayment} disabled={!valid}>
                  {remaining > 0 ? 'Lançar pagamento parcial' : 'Marcar como paga'}
                </Button>
              </div>
            </form>
          )
        })()}
      </Modal>
      <CreditCardStatementImportModal
        isOpen={showStatementImport}
        onClose={() => { if (!importingStatement) setShowStatementImport(false) }}
        cards={cards}
        onImport={importStatementItems}
        importing={importingStatement}
      />
    </section>
  )
}
