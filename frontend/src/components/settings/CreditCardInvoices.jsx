import { Button, Badge } from '../common'
import { FileText } from 'lucide-react'
import { downloadPdfReport } from '../../services/pdfExport'
import { getInvoiceDueHint } from '../../services/creditCardInvoices'

const STATUS_CONFIG = {
  open: { label: 'Aberta', variant: 'info' },
  closed: { label: 'Fechada · aguardando pagamento', variant: 'warning' },
  paid: { label: 'Paga', variant: 'success' }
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
  const today = todayInSaoPaulo()
  return (
    <div className="credit-card-invoices">
      <h4>Faturas</h4>
      <p className="form-hint">
        Uma fatura reúne as despesas lançadas no cartão dentro do ciclo de fechamento dele.
        Fatura aberta ainda recebe compras; depois do fechamento, marque como paga ao quitar.
      </p>
      {loading ? <p className="form-hint" role="status">Carregando faturas…</p> : !invoices.length ? (
        <p className="form-hint">
          Nenhuma compra de cartão neste período. Ao lançar uma despesa, escolha o cartão em
          “Foi no cartão?” para ela entrar na fatura dele — compras sem cartão não aparecem aqui.
        </p>
      ) : (
        <div className="settings-list">
          {invoices.map(invoice => {
            const status = STATUS_CONFIG[invoice.status] || STATUS_CONFIG.open
            const dueHint = getInvoiceDueHint(invoice, today)
            return (
              <div key={`${invoice.creditCardId}-${invoice.periodEnd}`} className="settings-list-row credit-card-invoice-row">
                <span className="credit-card-invoice-summary">
                  <span className="credit-card-invoice-title">
                    <strong>{invoice.cardName} — {dateLabel(invoice.periodEnd, { month: 'long', year: 'numeric' })}</strong>
                    <Badge variant={status.variant} size="sm">{status.label}</Badge>
                  </span>
                  <small>
                    Período {dateLabel(invoice.periodStart)} a {dateLabel(invoice.periodEnd)} · vence {dateLabel(invoice.dueDate)}
                    {dueHint ? ` (${dueHint})` : ''}
                  </small>
                  <strong className="credit-card-invoice-total">{money(invoice.total)}</strong>
                  <details>
                    <summary>{invoice.transactions.length} {invoice.transactions.length === 1 ? 'compra' : 'compras'}</summary>
                    {invoice.transactions.map(transaction => <small key={transaction.id} className="credit-card-invoice-transaction">{dateLabel(transaction.date)} · {transaction.description} · {money(transaction.amount)}</small>)}
                  </details>
                </span>
                <span className="credit-card-invoice-actions">
                  <Button variant="ghost" size="sm" onClick={() => exportInvoicePdf(invoice)} title="Baixar fatura em PDF"><FileText size={15} aria-hidden="true" />PDF</Button>
                  {invoice.status !== 'open' && (
                    <Button variant={invoice.status === 'paid' ? 'ghost' : 'secondary'} size="sm" onClick={() => onTogglePaid(invoice)} title={invoice.status === 'paid' ? 'Voltar para pendente' : 'Marcar esta fatura como paga'}>
                      {invoice.status === 'paid' ? 'Marcar pendente' : 'Marcar paga'}
                    </Button>
                  )}
                </span>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
