import { useMemo, useState } from 'react'
import { FileText, Scale, TrendingUp } from 'lucide-react'
import { Badge, Card } from '../common'
import { calculatePortfolioRebalance } from '../../services/portfolioRebalance'
import { compareInvestmentScenarios } from '../../services/investmentScenarioComparator'
import { buildIrpfAnnualReport } from '../../services/irpfReport'
import { formatCurrency } from '../../utils/formatters'

const ICON_CHIP = {
  width: '34px',
  height: '34px',
  borderRadius: '10px',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  flexShrink: 0
}

function InvestmentsSmartTools({ positions = [], incomes = [] }) {
  const [contribution, setContribution] = useState('1000')
  const [taxYear] = useState(() => new Date().getUTCFullYear())

  const totalCurrent = useMemo(
    () => positions.reduce((sum, p) => sum + (Number(p.currentValue) || 0), 0),
    [positions]
  )

  const rebalance = useMemo(() => {
    const classTotals = new Map()
    for (const p of positions) {
      const cls = p.assetClass || 'Outros'
      classTotals.set(cls, (classTotals.get(cls) || 0) + (Number(p.currentValue) || 0))
    }
    const classes = [...classTotals.keys()]
    const equalTarget = classes.length > 0 ? 100 / classes.length : 0

    return calculatePortfolioRebalance({
      positions: [...classTotals.entries()].map(([assetClass, currentValue]) => ({ assetClass, currentValue })),
      targets: classes.map((assetClass) => ({ assetClass, targetPercent: equalTarget })),
      contributionAmount: Number(contribution) || 0
    })
  }, [positions, contribution])

  const scenarios = useMemo(() => compareInvestmentScenarios({
    initialAmount: totalCurrent,
    monthlyContribution: Number(contribution) || 0,
    horizons: [1, 5, 10]
  }), [totalCurrent, contribution])

  const irpf = useMemo(() => buildIrpfAnnualReport({
    taxYear,
    positions: positions.map((p) => ({
      name: p.name,
      ticker: p.ticker,
      type: p.assetClass,
      quantity: p.quantity,
      amount: p.currentValue ?? p.amount ?? 0
    })),
    incomes
  }), [taxYear, positions, incomes])

  return (
    <section className="section" aria-label="Ferramentas inteligentes de investimentos" style={{ marginTop: '24px' }}>
      <div className="section-header">
        <div>
          <h2 className="section-title">Ferramentas inteligentes</h2>
          <p className="section-subtitle">Rebalanceamento, projeção comparativa e resumo anual para IRPF</p>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(270px, 1fr))', gap: '16px' }}>
        <Card className="card-hover" style={{ padding: '20px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', marginBottom: '14px' }}>
            <span style={{ fontWeight: 600, fontSize: '0.95rem' }}>Onde aportar este mês</span>
            <span style={{ ...ICON_CHIP, background: 'rgba(59, 130, 246, 0.14)', color: 'var(--color-primary)' }}>
              <Scale size={17} aria-hidden="true" />
            </span>
          </div>
          <label className="form-hint" htmlFor="rebalance-contribution" style={{ display: 'block', marginBottom: '6px' }}>
            Valor do aporte (R$)
          </label>
          <input
            id="rebalance-contribution"
            type="number"
            min="0"
            step="50"
            className="form-input"
            value={contribution}
            onChange={(e) => setContribution(e.target.value)}
            style={{ width: '100%', marginBottom: '12px' }}
          />
          {rebalance.suggestions.length === 0 ? (
            <p className="form-hint" style={{ margin: 0 }}>Cadastre ativos para gerar sugestões de aporte.</p>
          ) : (
            <div style={{ display: 'grid', gap: '8px', fontSize: '0.86rem' }}>
              {rebalance.suggestions.slice(0, 4).map((item) => (
                <div key={item.assetClass} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                  <span>
                    <strong>{item.assetClass}</strong>
                    <span className="form-hint" style={{ marginLeft: '6px' }}>
                      {item.currentPercent.toFixed(1)}% → {item.projectedPercent.toFixed(1)}%
                    </span>
                  </span>
                  <Badge variant="info" size="sm">{formatCurrency(item.suggestedAmount)}</Badge>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="card-hover" style={{ padding: '20px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', marginBottom: '14px' }}>
            <span style={{ fontWeight: 600, fontSize: '0.95rem' }}>Poupança vs. CDI vs. Carteira</span>
            <span style={{ ...ICON_CHIP, background: 'rgba(16, 185, 129, 0.14)', color: 'var(--color-success)' }}>
              <TrendingUp size={17} aria-hidden="true" />
            </span>
          </div>
          <div style={{ display: 'grid', gap: '10px', fontSize: '0.87rem' }}>
            {scenarios.map((row) => (
              <div
                key={row.years}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '8px',
                  padding: '8px 10px',
                  borderRadius: '8px',
                  background: 'var(--color-bg-secondary)'
                }}
              >
                <strong>{row.years} ano(s)</strong>
                <span style={{ color: 'var(--color-text-secondary)' }}>CDI {formatCurrency(row.cdi)}</span>
                <span style={{ color: 'var(--color-success)', fontWeight: 600 }}>+{formatCurrency(row.portfolioAdvantageVsSavings)}</span>
              </div>
            ))}
          </div>
        </Card>

        <Card className="card-hover" style={{ padding: '20px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', marginBottom: '14px' }}>
            <span style={{ fontWeight: 600, fontSize: '0.95rem' }}>Apoio ao IRPF ({taxYear})</span>
            <span style={{ ...ICON_CHIP, background: 'rgba(139, 92, 246, 0.14)', color: '#a78bfa' }}>
              <FileText size={17} aria-hidden="true" />
            </span>
          </div>
          <div style={{ display: 'grid', gap: '8px', fontSize: '0.88rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--color-text-secondary)' }}>Posição consolidada</span>
              <strong>{formatCurrency(irpf.totalCostBasis)}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--color-text-secondary)' }}>Dividendos (isentos)</span>
              <strong style={{ color: 'var(--color-success)' }}>{formatCurrency(irpf.incomeSummary.dividendsExempt)}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--color-text-secondary)' }}>FIIs (isentos)</span>
              <strong style={{ color: 'var(--color-success)' }}>{formatCurrency(irpf.incomeSummary.fiiYieldsExempt)}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--color-text-secondary)' }}>JCP (tributação excl.)</span>
              <strong>{formatCurrency(irpf.incomeSummary.jcpExclusiveTax)}</strong>
            </div>
          </div>
        </Card>
      </div>
    </section>
  )
}

export default InvestmentsSmartTools
