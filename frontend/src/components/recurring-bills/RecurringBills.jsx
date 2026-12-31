import { CalendarClock } from 'lucide-react'
import { getOccurrenceTemporalStatus } from '../../services/recurringOccurrences.js'
import { StatusBadge } from '../common'
import '../../App.css'

const FREQUENCY_LABELS = {
  weekly: 'Semanal',
  biweekly: 'Quinzenal',
  monthly: 'Mensal',
  quarterly: 'Trimestral',
  semiannual: 'Semestral',
  yearly: 'Anual'
}

function getFrequencyLabel(frequency) {
  return FREQUENCY_LABELS[frequency] || frequency
}

function formatDueDate(dueDate) {
  const vencimento = new Date(`${dueDate}T00:00:00`)
  if (Number.isNaN(vencimento.getTime())) return 'Sem data de vencimento'
  return `Vence ${vencimento.toLocaleDateString('pt-BR')}`
}

function RecurringBills({
  bills,
  currencyFormatter,
  onManage,
  onTogglePaid,
  busyId,
  selectedMonth
}) {
  return (
    <div className="recurring-bills">
      <div className="recurring-bills-header">
        <h2 className="recurring-bills-title">
          <CalendarClock size={18} strokeWidth={2} aria-hidden="true" />
          Contas recorrentes
          <span className="recurring-bills-count">{bills.length}</span>
        </h2>
        {onManage && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={onManage}>
            Gerenciar
          </button>
        )}
      </div>

      <div className="recurring-bills-list">
        {bills.length > 0 ? (
          bills.map((bill) => {
            const { status, relativeLabel } = getOccurrenceTemporalStatus({
              dueDate: bill.dueDate,
              status: bill.status,
              selectedMonth
            })

            return (
              <div key={bill.id} className={`recurring-bill-item is-${status}`}>
                <span className="recurring-bill-item-icon" aria-hidden="true">
                  <CalendarClock size={18} strokeWidth={2} />
                </span>

                <div className="recurring-bill-info">
                  <div className="recurring-bill-main-row">
                    <p className="recurring-bill-name">{bill.description}</p>
                    <StatusBadge status={status} />
                  </div>
                  <div className="recurring-bill-meta-row">
                    <span className="recurring-bill-meta">
                      {formatDueDate(bill.dueDate)}
                    </span>
                    <span className="recurring-bill-separator" aria-hidden="true">•</span>
                    <span className="recurring-bill-meta">{getFrequencyLabel(bill.frequency)}</span>
                    {relativeLabel && (
                      <>
                        <span className="recurring-bill-separator" aria-hidden="true">•</span>
                        <span className={`recurring-bill-relative is-${status}`}>
                          {relativeLabel}
                        </span>
                      </>
                    )}
                  </div>
                </div>

                <div className="recurring-bill-side">
                  <p className="recurring-bill-amount">{currencyFormatter(bill.amount)}</p>
                  {bill.creditCardId ? (
                    <span className="form-hint" role="status">Automático no cartão</span>
                  ) : onTogglePaid && (
                    <button
                      type="button"
                      className={`btn btn-sm ${status === 'paid' ? 'btn-secondary' : 'btn-success'}`}
                      onClick={() => onTogglePaid(bill)}
                      disabled={busyId === bill.id}
                      aria-label={status === 'paid'
                        ? `Desmarcar pagamento de ${bill.description}`
                        : `Marcar ${bill.description} como pago`}
                    >
                      {busyId === bill.id ? 'Processando…' : status === 'paid' ? 'Desmarcar' : 'Pagar'}
                    </button>
                  )}
                </div>
              </div>
            )
          })
        ) : (
          <div className="recurring-bill-empty">
            <h3 className="recurring-bill-empty-title">Tudo em dia</h3>
            <p className="recurring-bill-empty-description">Nenhuma conta vencendo neste período.</p>
            {onManage && (
              <button type="button" className="btn btn-primary btn-sm" style={{ marginTop: '16px' }} onClick={onManage}>
                Adicionar conta recorrente
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

export default RecurringBills
