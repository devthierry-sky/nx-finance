import { ArrowDownRight, ArrowUpRight, LineChart, Minus } from 'lucide-react'

function formatPercent(value) {
  const formatted = Math.abs(value).toLocaleString('pt-BR', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1
  })
  if (value > 0) return `+${formatted}%`
  if (value < 0) return `−${formatted}%`
  return `${formatted}%`
}

function PortfolioWidget({ overview, formatMoney = String, onManage }) {
  const formatValue = typeof formatMoney === 'function' ? formatMoney : String
  const summary = overview?.summary || {}
  const positions = Array.isArray(overview?.positions) ? overview.positions : []
  const hasPortfolio = positions.length > 0

  if (!hasPortfolio) {
    return (
      <div className="widget-card portfolio-widget">
        <div className="widget-card-header">
          <div className="widget-title-group">
            <span className="widget-icon is-portfolio" aria-hidden="true">
              <LineChart size={18} strokeWidth={2} />
            </span>
            <div>
              <h3 className="widget-title">Carteira de investimentos</h3>
              <p className="widget-subtitle">Patrimônio e resultado consolidados</p>
            </div>
          </div>
          {onManage && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={onManage}>
              Gerenciar
            </button>
          )}
        </div>

        <div className="widget-empty">
          <span className="widget-empty-icon" aria-hidden="true">
            <LineChart size={26} strokeWidth={1.5} />
          </span>
          <h4 className="widget-empty-title">Nenhum investimento cadastrado</h4>
          <p className="widget-empty-description">
            Registre seus ativos para acompanhar patrimônio, aportes e rentabilidade.
          </p>
          {onManage && (
            <button type="button" className="btn btn-primary btn-sm" onClick={onManage}>
              Ir para investimentos
            </button>
          )}
        </div>
      </div>
    )
  }

  const hasCurrentValue = summary.currentValue !== null && summary.currentValue !== undefined
  const netInvested = Number(summary.netInvested) || 0
  const hasNominalResult = summary.nominalResult !== null && summary.nominalResult !== undefined
  const nominalResult = hasNominalResult ? Number(summary.nominalResult) : null
  const returnPercent = hasNominalResult && netInvested > 0
    ? (nominalResult / netInvested) * 100
    : null
  const tone = nominalResult === null
    ? 'neutral'
    : nominalResult > 0
      ? 'positive'
      : nominalResult < 0
        ? 'negative'
        : 'neutral'
  const ToneIcon = tone === 'positive' ? ArrowUpRight : tone === 'negative' ? ArrowDownRight : Minus

  return (
    <div className="widget-card portfolio-widget">
      <div className="widget-card-header">
        <div className="widget-title-group">
          <span className="widget-icon is-portfolio" aria-hidden="true">
            <LineChart size={18} strokeWidth={2} />
          </span>
          <div>
            <h3 className="widget-title">Carteira de investimentos</h3>
            <p className="widget-subtitle">Patrimônio e resultado consolidados</p>
          </div>
        </div>
        {onManage && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={onManage}>
            Gerenciar
          </button>
        )}
      </div>

      <div className="portfolio-highlight">
        <span className="portfolio-label">Patrimônio atual</span>
        <strong className="portfolio-value">
          {hasCurrentValue ? formatValue(summary.currentValue) : 'Indisponível'}
        </strong>
        <span className="portfolio-count">
          {positions.length} {positions.length === 1 ? 'ativo na carteira' : 'ativos na carteira'}
        </span>
      </div>

      <div className="portfolio-metrics">
        <div className="portfolio-metric">
          <span className="portfolio-metric-label">Total investido</span>
          <span className="portfolio-metric-value">{formatValue(netInvested)}</span>
        </div>
        <div className={`portfolio-metric is-${tone}`}>
          <span className="portfolio-metric-label">Resultado nominal</span>
          <span className="portfolio-metric-value">
            {hasNominalResult ? formatValue(nominalResult) : 'Indisponível'}
          </span>
          {hasNominalResult && returnPercent !== null ? (
            <span className={`portfolio-result-badge is-${tone}`}>
              <ToneIcon size={13} strokeWidth={2} aria-hidden="true" />
              {formatPercent(returnPercent)}
            </span>
          ) : (
            <span className="portfolio-metric-note">
              {hasNominalResult ? 'Sem base de aportes' : 'Sem cotação disponível'}
            </span>
          )}
        </div>
      </div>
    </div>
  )
}

export default PortfolioWidget
