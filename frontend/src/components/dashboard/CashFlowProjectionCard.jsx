import { AlertTriangle, TrendingDown, TrendingUp } from 'lucide-react'
import { Badge, Card } from '../common'

function formatDate(value) {
  if (!value) return ''
  return new Date(`${value}T12:00:00`).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' })
}

function CashFlowProjectionCard({ projection, formatMoney }) {
  const checkpoints = [
    { label: '30 dias', amount: projection.checkpoints.day30 },
    { label: '60 dias', amount: projection.checkpoints.day60 },
    { label: '90 dias', amount: projection.checkpoints.day90 }
  ]

  return (
    <Card style={{ padding: '20px', marginTop: '16px' }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '12px', marginBottom: '14px', flexWrap: 'wrap' }}>
        <div>
          <h3 style={{ margin: 0, fontSize: '1rem' }}>Fluxo de caixa projetado</h3>
          <p className="form-hint" style={{ margin: '4px 0 0' }}>Saldo estimado com contas, faturas e receitas previstas.</p>
        </div>
        <Badge variant={projection.willGoNegative ? 'danger' : 'success'} size="sm">
          {projection.willGoNegative ? 'Saldo pode ficar negativo' : 'Saldo projetado positivo'}
        </Badge>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))', gap: '10px' }}>
        {checkpoints.map(point => (
          <div key={point.label} style={{ padding: '12px', borderRadius: '10px', background: 'var(--color-bg-secondary)', border: '1px solid var(--color-border-primary)' }}>
            <span className="form-hint" style={{ display: 'block', margin: '0 0 5px' }}>{point.label}</span>
            <strong style={{ color: point.amount < 0 ? 'var(--color-danger)' : 'var(--color-text-primary)' }}>{formatMoney(point.amount)}</strong>
          </div>
        ))}
      </div>
      <p className="form-hint" style={{ display: 'flex', alignItems: 'center', gap: '6px', margin: '12px 0 0' }}>
        {projection.willGoNegative ? <AlertTriangle size={15} aria-hidden="true" /> : projection.lowestBalance >= projection.startingBalance ? <TrendingUp size={15} aria-hidden="true" /> : <TrendingDown size={15} aria-hidden="true" />}
        {projection.willGoNegative
          ? `Primeiro saldo negativo previsto em ${formatDate(projection.firstNegativeDate)}.`
          : `Menor saldo previsto: ${formatMoney(projection.lowestBalance)} em ${formatDate(projection.lowestBalanceDate)}.`}
      </p>
    </Card>
  )
}

export default CashFlowProjectionCard
