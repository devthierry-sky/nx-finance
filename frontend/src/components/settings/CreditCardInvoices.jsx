import { Button } from '../common'
import { FileText } from 'lucide-react'
import { downloadPdfReport } from '../../services/pdfExport'

function dateLabel(value, options) {
  return new Date(`${value}T12:00:00`).toLocaleDateString('pt-BR', options)
}

function money(value) {
  return Number(value).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

function exportInvoicePdf(invoice) {
  downloadPdfReport({
    title: `Fatura do cartão ${invoice.cardName}`,
    subtitle: `Período ${dateLabel(invoice.periodStart)} a ${dateLabel(invoice.periodEnd)} · vencimento ${dateLabel(invoice.dueDate)} · ${invoice.status === 'paid' ? 'paga' : invoice.status === 'closed' ? 'fechada' : 'aberta'}`,
    lines: [
      `Total da fatura: ${money(invoice.total)}`,
      `Compras: ${invoice.transactions.length}`,
      '',
      ...invoice.transactions.map(transaction => `${dateLabel(transaction.date)} | ${transaction.description} | ${money(transaction.amount)}`)
    ],
    filename: `monevo-fatura-${invoice.periodEnd}-${invoice.creditCardId.slice(0, 8)}.pdf`
  })
}

export default function CreditCardInvoices({ invoices, loading, onTogglePaid }) {
  return (
    <div className="credit-card-invoices">
      <h4>Faturas recentes</h4>
      <p className="form-hint">As compras são agrupadas pelo fechamento do cartão. Faturas abertas ainda recebem compras; faturas fechadas podem ser marcadas como pagas.</p>
      {loading ? <p className="form-hint">Carregando faturas…</p> : !invoices.length ? <p className="form-hint">Nenhuma compra de cartão encontrada nos últimos meses.</p> : (
        <div className="settings-list">
          {invoices.map(invoice => <div key={`${invoice.creditCardId}-${invoice.periodEnd}`} className="settings-list-row credit-card-invoice-row">
            <span className="credit-card-invoice-summary">
              <strong>{invoice.cardName} — {dateLabel(invoice.periodEnd, { month: 'long', year: 'numeric' })}</strong>
              <small>{invoice.status === 'paid' ? 'Paga' : invoice.status === 'closed' ? 'Fechada' : 'Aberta'} · período {dateLabel(invoice.periodStart)} a {dateLabel(invoice.periodEnd)} · vence {dateLabel(invoice.dueDate)}</small>
              <strong>{money(invoice.total)}</strong>
              <details>
                <summary>{invoice.transactions.length} {invoice.transactions.length === 1 ? 'compra' : 'compras'}</summary>
                {invoice.transactions.map(transaction => <small key={transaction.id} className="credit-card-invoice-transaction">{dateLabel(transaction.date)} · {transaction.description} · {money(transaction.amount)}</small>)}
              </details>
            </span>
            <span className="credit-card-invoice-actions">
              <Button variant="ghost" size="sm" onClick={() => exportInvoicePdf(invoice)} title="Baixar fatura em PDF"><FileText size={15} aria-hidden="true" />PDF</Button>
              {invoice.status !== 'open' && <Button variant={invoice.status === 'paid' ? 'ghost' : 'secondary'} size="sm" onClick={() => onTogglePaid(invoice)}>{invoice.status === 'paid' ? 'Marcar pendente' : 'Marcar paga'}</Button>}
            </span>
          </div>)}
        </div>
      )}
    </div>
  )
}
