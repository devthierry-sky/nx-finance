import { LineChart, TrendingDown, TrendingUp, Wallet } from 'lucide-react'

const ICONS = {
  balance: Wallet,
  income: TrendingUp,
  expense: TrendingDown,
  investment: LineChart
}

function StatCard({ title, value, type, hint }) {
  const Icon = ICONS[type] || Wallet

  return (
    <div className={`stat-card stat-card-${type}`}>
      <span className="stat-card-icon" aria-hidden="true">
        <Icon size={18} strokeWidth={2} />
      </span>
      <div className="stat-card-copy">
        <p className="stat-card-label">{title}</p>
        <p className="stat-card-value">{value}</p>
        {hint && <p className="stat-card-hint" title={hint}>{hint}</p>}
      </div>
    </div>
  )
}

export default StatCard
