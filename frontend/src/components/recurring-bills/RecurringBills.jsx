import { CalendarClock } from 'lucide-react'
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

function getRelativeLabel(dueDate, status, today) {
  if (status === 'paid') return 'Pago'

  const due = new Date(`${dueDate}T00:00:00`)
  if (Number.isNaN(due.getTime())) return ''

  const diff = Math.round((due - today) / (1000 * 60 * 60 * 24))

  if (diff === 0) return 'Vence hoje'
  if (diff === 1) return 'Vence amanhã'
  if (diff > 1) return `Vence em ${diff} dias`
  return `Atrasado há ${Math.abs(diff)} dia${Math.abs(diff) !== 1 ? 's' : ''}`
}

function RecurringBills({ bills, currencyFormatter, onManage, onTogglePaid, busyId }) {
  const hoje = new Date()
  hoje.setHours(0, 0, 0, 0)

  const getStatus = (bill) => {
    if (bill.status === 'paid') return 'paid'
    const vencimento = new Date(`${bill.dueDate}T00:00:00`)
    if (Number.isNaN(vencimento.getTime())) return 'pending'
    return vencimento < hoje ? 'overdue' : 'pending'
  }

  return (
    <div className="recurring-bills">
      <div className="recurring-bills-header">
        <h3 className="recurring-bills-title">
          <CalendarClock size={18} strokeWidth={2} aria-hidden="true" />
          Contas recorrentes
          <span className="recurring-bills-count">{bills.length}</span>
        </h3>
        {onManage && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={onManage}>
            Gerenciar
          </button>
        )}
      </div>

      <div className="recurring-bills-list">
        {bills.length > 0 ? (
          bills.map((bill) => {
            const status = getStatus(bill)
            const vencimento = new Date(`${bill.dueDate}T00:00:00`)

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
                      Vence {vencimento.toLocaleDateString('pt-BR')}
                    </span>
                    <span className="recurring-bill-separator" aria-hidden="true">•</span>
                    <span className="recurring-bill-meta">{getFrequencyLabel(bill.frequency)}</span>
                    <span className="recurring-bill-separator" aria-hidden="true">•</span>
                    <span className={`recurring-bill-relative is-${status}`}>
                      {getRelativeLabel(bill.dueDate, status, hoje)}
                    </span>
                  </div>
                </div>

                <div className="recurring-bill-side">
                  <p className="recurring-bill-amount">{currencyFormatter(bill.amount)}</p>
                  {onTogglePaid && (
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
