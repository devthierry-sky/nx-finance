import { useState } from 'react'
import { Button } from '../common'
import { ChevronDown, FileText, Trash2 } from 'lucide-react'
import { downloadPdfReport } from '../../services/pdfExport'
import { getInvoiceDueHint, getInvoicePeriodLabel } from '../../services/creditCardInvoices'

const STATUS_LABELS = {
  open: 'Aberta',
  closed: 'Fechada',
  paid: 'Paga'
}

function dateLabel(value, options) {
  return new Date(`${value}T12:00:00`).toLocaleDateString('pt-BR', options)
}

function todayInSaoPaulo() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date())
}

function money(value) {
  return Number(value).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

function exportInvoicePdf(invoice) {
  downloadPdfReport({
    title: `Fatura do cartão ${invoice.cardName}`,
    subtitle: `Período ${dateLabel(invoice.periodStart)} a ${dateLabel(invoice.periodEnd)} · vencimento ${dateLabel(invoice.dueDate)} · ${invoice.status === 'paid' ? 'paga' : invoice.status === 'closed' ? 'fechada' : 'aberta'}`,
    summary: [
      { label: 'Total da fatura', value: money(invoice.total) },
      { label: 'Compras', value: String(invoice.transactions.length) },
      { label: 'Vencimento', value: dateLabel(invoice.dueDate) }
    ],
    table: {
      headers: [
        { label: 'Data', width: 82 },
        { label: 'Descrição', width: 322 },
        { label: 'Valor', width: 107, align: 'right' }
      ],
      rows: invoice.transactions.map(transaction => [
        dateLabel(transaction.date),
        transaction.description,
        { text: money(transaction.amount), align: 'right', tone: 'negative', bold: true }
      ])
    },
    filename: `nx-finance-fatura-${invoice.periodEnd}-${invoice.creditCardId.slice(0, 8)}.pdf`
  })
}

export default function CreditCardInvoices({ invoices, loading, onTogglePaid, onDelete }) {
  const today = todayInSaoPaulo()
  const [expandedKeys, setExpandedKeys] = useState(() => new Set())

  const toggleExpand = key => {
    setExpandedKeys(prev => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }
  return (
    <div className="credit-card-invoices">
      <div className="invoice-list-head">
        <h4>Faturas</h4>
        <p className="form-hint">Compras agrupadas pelo fechamento de cada cartão.</p>
      </div>
      {loading ? <p className="form-hint" role="status">Carregando faturas…</p> : !invoices.length ? (
        <p className="form-hint">
          Nenhuma compra de cartão neste período. Ao lançar uma despesa, escolha o cartão em
          “Foi no cartão?” para ela entrar na fatura dele — compras sem cartão não aparecem aqui.
        </p>
      ) : (
        <div className="invoice-list" style={{ display: 'grid', gap: '12px' }}>
          {invoices.map(invoice => {
            const dueHint = getInvoiceDueHint(invoice, today)
            const rawPeriodLabel = getInvoicePeriodLabel(invoice)
            const periodLabel = rawPeriodLabel.charAt(0).toUpperCase() + rawPeriodLabel.slice(1)
            const paidDate = invoice.paidAt ? String(invoice.paidAt).slice(0, 10) : null
            const hasPartial = invoice.partialPaid > 0 && invoice.status !== 'paid'
            const partialPercent = invoice.total > 0 ? Math.min(Math.round((invoice.partialPaid / invoice.total) * 100), 100) : 0
            const statusStyle = invoice.status === 'paid'
              ? { background: 'rgba(16, 185, 129, 0.14)', color: 'var(--color-success)' }
              : invoice.status === 'closed'
                ? { background: 'rgba(245, 158, 11, 0.14)', color: 'var(--color-warning)' }
                : { background: 'rgba(59, 130, 246, 0.14)', color: 'var(--color-primary)' }

            const invoiceKey = `${invoice.creditCardId}-${invoice.periodEnd}`
            const isExpanded = expandedKeys.has(invoiceKey)

            return (
              <article
                key={invoiceKey}
                className="invoice-row"
                style={{
                  background: 'var(--color-bg-secondary)',
                  border: '1px solid var(--color-border-primary)',
                  borderRadius: '12px',
                  padding: '16px 18px',
                  gap: '16px'
                }}
              >
                <div className="invoice-row-main" style={{ display: 'grid', gap: '6px' }}>
                  <div className="credit-card-invoice-title" style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <strong style={{ fontSize: '1rem' }}>{invoice.cardName}</strong>
                    <span
                      className={`invoice-row-status is-${invoice.status}`}
                      style={{
                        ...statusStyle,
                        padding: '2px 8px',
                        borderRadius: '999px',
                        fontSize: '0.75rem',
                        fontWeight: 600
                      }}
                    >
                      {STATUS_LABELS[invoice.status] || invoice.status}
                    </span>
                    <span className="invoice-row-period" style={{ fontSize: '0.82rem', color: 'var(--color-text-secondary)' }}>
                      {periodLabel}
                    </span>
                    <strong
                      className="credit-card-invoice-total"
                      style={{
                        fontSize: '1.05rem',
                        letterSpacing: '-0.02em',
                        marginLeft: '8px',
                        paddingLeft: '14px',
                        borderLeft: '1px solid var(--color-border-primary)',
                        whiteSpace: 'nowrap'
                      }}
                    >
                      {money(hasPartial ? invoice.remainingAmount : invoice.total)}
                    </strong>
                  </div>
                  <small className="invoice-row-meta" style={{ color: 'var(--color-text-secondary)' }}>
                    {invoice.status === 'paid' && paidDate
                      ? `Vence ${dateLabel(invoice.dueDate)} · paga em ${dateLabel(paidDate)}`
                      : `Vence ${dateLabel(invoice.dueDate)}${dueHint ? ` · ${dueHint}` : ''}`}
                  </small>
                  {hasPartial && (
                    <small className="form-hint" style={{ margin: 0 }}>
                      Total: {money(invoice.total)} · Pago: {money(invoice.partialPaid)}
                    </small>
                  )}
                  {hasPartial && (
                    <div style={{ maxWidth: '280px', marginTop: '2px' }}>
                      <div className="progress" style={{ height: '5px' }}>
                        <div className="progress-fill normal" style={{ width: `${partialPercent}%` }} />
                      </div>
                    </div>
                  )}
                  <div style={{ marginTop: '4px' }}>
                    <button
                      type="button"
                      onClick={() => toggleExpand(invoiceKey)}
                      aria-expanded={isExpanded}
                      style={{
                        background: 'none',
                        border: 'none',
                        padding: '4px 6px',
                        marginLeft: '-6px',
                        borderRadius: '6px',
                        cursor: 'pointer',
                        userSelect: 'none',
                        fontSize: '0.85rem',
                        color: 'var(--color-text-secondary)',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '5px',
                        transition: 'color 0.18s ease, background-color 0.18s ease'
                      }}
                    >
                      <span>{invoice.transactions.length} {invoice.transactions.length === 1 ? 'compra' : 'compras'}</span>
                      <ChevronDown
                        size={14}
                        aria-hidden="true"
                        style={{
                          transform: isExpanded ? 'rotate(180deg)' : 'rotate(0deg)',
                          transition: 'transform 0.22s ease'
                        }}
                      />
                    </button>
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateRows: isExpanded ? '1fr' : '0fr',
                        opacity: isExpanded ? 1 : 0,
                        transition: 'grid-template-rows 0.24s ease, opacity 0.2s ease'
                      }}
                    >
                      <div style={{ overflow: 'hidden' }}>
                        <div style={{ display: 'grid', gap: '4px', marginTop: '8px', paddingTop: '8px', borderTop: '1px solid var(--color-border-primary)' }}>
                          {invoice.transactions.map(transaction => (
                            <small key={transaction.id} className="credit-card-invoice-transaction" style={{ display: 'flex', justifyContent: 'space-between', gap: '12px' }}>
                              <span>{dateLabel(transaction.date)} · {transaction.description}</span>
                              <strong>{money(transaction.amount)}</strong>
                            </small>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
                <div className="invoice-row-side" style={{ display: 'grid', justifyItems: 'end', alignContent: 'start', gap: '6px' }}>
                  <span className="credit-card-invoice-actions">
                    <Button variant="ghost" size="sm" onClick={() => exportInvoicePdf(invoice)} title="Baixar fatura em PDF" aria-label="Baixar fatura em PDF"><FileText size={15} aria-hidden="true" /></Button>
                    <Button variant="danger" size="sm" onClick={() => onDelete?.(invoice)} title="Excluir fatura e todas as compras deste ciclo" aria-label={`Excluir fatura de ${invoice.cardName}`}><Trash2 size={15} aria-hidden="true" /></Button>
                    <Button variant={invoice.status === 'paid' ? 'ghost' : 'secondary'} size="sm" onClick={() => onTogglePaid(invoice)} title={invoice.status === 'paid' ? 'Voltar para pendente' : invoice.status === 'open' ? 'Marcar esta fatura como paga antes do fechamento' : 'Marcar esta fatura como paga'}>
                      {invoice.status === 'paid' ? 'Marcar pendente' : 'Marcar paga'}
                    </Button>
                  </span>
                </div>
              </article>
            )
          })}
        </div>
      )}
    </div>
  )
}
