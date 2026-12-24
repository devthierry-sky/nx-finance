import { ArrowRight, LineChart, Minus, TrendingDown, TrendingUp, Wallet } from 'lucide-react'

const ICONS = {
  balance: Wallet,
  income: TrendingUp,
  expense: TrendingDown,
  investment: LineChart
}

function TrendIcon({ direction }) {
  if (direction === 'up') return <TrendingUp size={14} strokeWidth={2} aria-hidden="true" />
  if (direction === 'down') return <TrendingDown size={14} strokeWidth={2} aria-hidden="true" />
  return <Minus size={14} strokeWidth={2} aria-hidden="true" />
}

function StatCard({
  title,
  value,
  type,
  hint,
  featured = false,
  trend,
  secondary,
  onAction,
  actionLabel
}) {
  const Icon = ICONS[type] || Wallet

  return (
    <article className={`stat-card stat-card-${type} ${featured ? 'stat-card-featured' : ''}`.trim()}>
      <div className="stat-card-header">
        <span className="stat-card-icon" aria-hidden="true">
          <Icon size={18} strokeWidth={2} />
        </span>
        {trend && (
          <span className={`stat-card-trend is-${trend.tone || 'neutral'}`}>
            <TrendIcon direction={trend.direction} />
            <span>{trend.label}</span>
          </span>
        )}
      </div>

      <div className="stat-card-copy">
        <p className="stat-card-label">{title}</p>
        <p className="stat-card-value">{value}</p>
        {secondary && <p className="stat-card-secondary">{secondary}</p>}
        {hint && <p className="stat-card-hint">{hint}</p>}
        {onAction && (
          <button type="button" className="stat-card-action" onClick={onAction}>
            {actionLabel || 'Ver detalhes'}
            <ArrowRight size={14} strokeWidth={2} aria-hidden="true" />
          </button>
        )}
      </div>
    </article>
  )
}

export default StatCard
