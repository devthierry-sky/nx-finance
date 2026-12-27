import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  Lightbulb,
  TrendingDown,
  TrendingUp
} from 'lucide-react'

const ACTION_LABELS = {
  budget: 'Revisar orçamentos',
  bill: 'Ver contas recorrentes',
  category: 'Ver movimentações',
  savings: 'Ver movimentações'
}

function getInsightIcon(insight) {
  if (insight.kind === 'budget') return AlertTriangle
  if (insight.kind === 'bill') return CalendarClock
  if (insight.kind === 'category') {
    return insight.tone === 'positive' ? TrendingDown : TrendingUp
  }
  return Lightbulb
}

function DashboardInsights({ insights, onAction }) {
  if (!insights || insights.length === 0) return null

  return (
    <section className="section dashboard-insights" aria-labelledby="dashboard-insights-title">
      <div className="section-header">
        <div>
          <h2 id="dashboard-insights-title" className="section-title">Dicas do mês</h2>
          <p className="section-subtitle">Avisos e oportunidades com base nas suas movimentações</p>
        </div>
      </div>

      <div className="insights-grid">
        {insights.map((insight) => {
          const Icon = getInsightIcon(insight)
          return (
            <article
              key={insight.id}
              className={`insight-card is-${insight.tone}`}
            >
              <span className="insight-icon" aria-hidden="true">
                <Icon size={18} strokeWidth={2} />
              </span>
              <div className="insight-content">
                <h3 className="insight-title">{insight.title}</h3>
                <p className="insight-detail">{insight.detail}</p>
                {insight.action && onAction && (
                  <button
                    type="button"
                    className="insight-action"
                    onClick={() => onAction(insight.action)}
                  >
                    {ACTION_LABELS[insight.kind] || 'Ver detalhes'}
                    <ArrowRight size={14} strokeWidth={2} aria-hidden="true" />
                  </button>
                )}
              </div>
            </article>
          )
        })}
      </div>
    </section>
  )
}

export default DashboardInsights
