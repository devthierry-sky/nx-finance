import { useMemo, useState } from 'react'
import { PiggyBank, Shield } from 'lucide-react'
import { Card } from '../common'
import { simulateEmergencyFund } from '../../services/financialSimulators'
import { calculateGoalVaultProgress } from '../../services/goalVaults'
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

function GoalSimulatorsPanel({ goals = [] }) {
  const [monthlyExpense, setMonthlyExpense] = useState('3000')
  const [targetMonths, setTargetMonths] = useState('6')

  const totalGoalsSaved = useMemo(
    () => goals.reduce((sum, g) => sum + (Number(g.currentAmount) || 0), 0),
    [goals]
  )

  const emergency = useMemo(() => simulateEmergencyFund({
    currentReserve: totalGoalsSaved,
    monthlyExpenses: Number(monthlyExpense) || 0,
    targetMonths: Number(targetMonths) || 6
  }), [totalGoalsSaved, monthlyExpense, targetMonths])

  const vaultSummary = useMemo(() => {
    const totalTarget = goals.reduce((sum, g) => sum + (Number(g.targetAmount) || 0), 0)
    return calculateGoalVaultProgress({
      goal: { id: 'all', targetAmount: totalTarget, currentAmount: totalGoalsSaved },
      linkedInvestments: []
    })
  }, [goals, totalGoalsSaved])

  return (
    <section className="section" aria-label="Simulador de reserva e cofres" style={{ marginTop: '24px' }}>
      <div className="section-header">
        <div>
          <h2 className="section-title">Reserva de emergência & Cofres</h2>
          <p className="section-subtitle">Veja quantos meses suas metas cobrem hoje</p>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '16px' }}>
        <Card className="card-hover" style={{ padding: '20px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', marginBottom: '8px' }}>
            <span style={{ fontWeight: 600, fontSize: '0.95rem' }}>Simulador de reserva</span>
            <span style={{ ...ICON_CHIP, background: 'rgba(59, 130, 246, 0.14)', color: 'var(--color-primary)' }}>
              <Shield size={17} aria-hidden="true" />
            </span>
          </div>
          <p className="form-hint" style={{ marginTop: 0, marginBottom: '12px', lineHeight: 1.4 }}>
            Calcula quanto guardar para se manter sem renda por alguns meses (<strong>Gasto mensal × Meses alvo</strong>).
          </p>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '14px' }}>
            <div>
              <label className="form-hint" htmlFor="emergency-expense" style={{ display: 'block', marginBottom: '4px' }}>
                Gasto mensal (R$)
              </label>
              <input
                id="emergency-expense"
                type="number"
                min="0"
                step="100"
                className="form-input"
                value={monthlyExpense}
                onChange={(e) => setMonthlyExpense(e.target.value)}
                style={{ width: '100%' }}
              />
            </div>
            <div>
              <label className="form-hint" htmlFor="emergency-months" style={{ display: 'block', marginBottom: '4px' }}>
                Meses alvo
              </label>
              <input
                id="emergency-months"
                type="number"
                min="1"
                max="36"
                className="form-input"
                value={targetMonths}
                onChange={(e) => setTargetMonths(e.target.value)}
                style={{ width: '100%' }}
              />
            </div>
          </div>
          <div className="progress" style={{ height: '6px', marginBottom: '10px' }}>
            <div className="progress-fill normal" style={{ width: `${Math.min(emergency.progressPercent, 100)}%` }} />
          </div>
          <div style={{ fontSize: '0.88rem', display: 'grid', gap: '6px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--color-text-secondary)' }}>Cobertura atual</span>
              <strong>{emergency.coveredMonths !== null ? `${emergency.coveredMonths} mês(es)` : '—'}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--color-text-secondary)' }}>Alvo ideal</span>
              <strong>{formatCurrency(emergency.targetAmount)}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--color-text-secondary)' }}>Falta</span>
              <strong style={{ color: emergency.missingAmount > 0 ? 'var(--color-warning)' : 'var(--color-success)' }}>
                {formatCurrency(emergency.missingAmount)} ({emergency.progressPercent}%)
              </strong>
            </div>
          </div>
        </Card>

        <Card className="card-hover" style={{ padding: '20px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', marginBottom: '14px' }}>
            <span style={{ fontWeight: 600, fontSize: '0.95rem' }}>Resumo consolidado das metas</span>
            <span style={{ ...ICON_CHIP, background: 'rgba(16, 185, 129, 0.14)', color: 'var(--color-success)' }}>
              <PiggyBank size={17} aria-hidden="true" />
            </span>
          </div>
          <div className="progress" style={{ height: '6px', marginBottom: '14px' }}>
            <div className="progress-fill normal" style={{ width: `${Math.min(vaultSummary.progressPercent, 100)}%` }} />
          </div>
          <div style={{ fontSize: '0.88rem', display: 'grid', gap: '8px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--color-text-secondary)' }}>Total guardado</span>
              <strong style={{ color: 'var(--color-success)' }}>{formatCurrency(vaultSummary.totalCurrentAmount)}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--color-text-secondary)' }}>Meta total</span>
              <strong>{formatCurrency(vaultSummary.targetAmount)}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--color-text-secondary)' }}>Restante</span>
              <strong>{formatCurrency(vaultSummary.remainingAmount)}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--color-text-secondary)' }}>Progresso geral</span>
              <strong>{vaultSummary.progressPercent}%</strong>
            </div>
          </div>
        </Card>
      </div>
    </section>
  )
}

export default GoalSimulatorsPanel
