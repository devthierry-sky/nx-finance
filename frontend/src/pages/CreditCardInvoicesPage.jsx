import { useMemo, useState } from 'react'
import { CreditCard, RefreshCw } from 'lucide-react'
import { apiClient } from '../services/api/apiClient'
import { useAsyncData } from '../hooks/useAsyncData'
import { Button, Card, ErrorState } from '../components/common'
import CreditCardInvoices from '../components/settings/CreditCardInvoices'
import { useFeedback } from '../components/common'
import '../App.css'

const FILTERS = [
  { id: 'all', label: 'Todas' },
  { id: 'open', label: 'Abertas' },
  { id: 'closed', label: 'Fechadas' },
  { id: 'paid', label: 'Pagas' }
]
const EMPTY_INVOICES = []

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

export default function CreditCardInvoicesPage() {
  const { notify } = useFeedback()
  const [status, setStatus] = useState('all')
  const [from, setFrom] = useState(() => shiftMonth(currentMonth(), -12))
  const [to, setTo] = useState(() => shiftMonth(currentMonth(), 1))
  const periodTooWide = monthIndex(to) - monthIndex(from) > 36
  const { data, loading, error, reload } = useAsyncData(async ({ signal }) => {
    if (periodTooWide) throw new Error('O intervalo máximo para consulta é de 37 meses.')
    const invoices = await apiClient.get(`/credit-cards/invoices?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`, { signal })
    return Array.isArray(invoices) ? invoices : []
  }, [from, to])

  const invoices = data || EMPTY_INVOICES
  const visible = useMemo(() => status === 'all' ? invoices : invoices.filter(invoice => invoice.status === status), [invoices, status])

  const togglePaid = async invoice => {
    const paid = invoice.status !== 'paid'
    try {
      await apiClient.patch(`/credit-cards/invoices/${invoice.creditCardId}/${invoice.periodEnd}/payment`, { paid })
      await reload()
      notify(paid ? 'Fatura marcada como paga.' : 'Fatura voltou para pendente.')
    } catch (requestError) { notify(requestError.message, { tone: 'error' }) }
  }

  return <section className="section invoice-page">
    <header className="section-header invoice-page-header">
      <div className="invoice-page-heading">
        <span className="invoice-page-icon"><CreditCard size={23} aria-hidden="true" /></span>
        <div><h1 className="section-title">Faturas de cartões</h1><p className="form-hint">Acompanhe os ciclos, compras, vencimentos e pagamentos dos seus cartões.</p></div>
      </div>
      <Button variant="secondary" onClick={() => void reload()} loading={loading}><RefreshCw size={16} aria-hidden="true" /> Atualizar</Button>
    </header>

    <Card className="invoice-page-card">
      <nav className="invoice-status-tabs" aria-label="Filtrar faturas">
        {FILTERS.map(filter => <button type="button" key={filter.id} className={status === filter.id ? 'invoice-status-tab active' : 'invoice-status-tab'} aria-pressed={status === filter.id} onClick={() => setStatus(filter.id)}>
          {filter.label}<span>{filter.id === 'all' ? invoices.length : invoices.filter(invoice => invoice.status === filter.id).length}</span>
        </button>)}
      </nav>
      <div className="invoice-period-filter">
        <label>De <input className="form-input" type="month" value={from} max={to} onChange={event => setFrom(event.target.value)} /></label>
        <label>Até <input className="form-input" type="month" value={to} min={from} onChange={event => setTo(event.target.value)} /></label>
        <span className="form-hint">Consulta até 37 meses por vez.</span>
      </div>
      {error ? <ErrorState message={error.message} onRetry={() => void reload()} /> : <CreditCardInvoices invoices={visible} loading={loading} onTogglePaid={togglePaid} />}
    </Card>
  </section>
}
