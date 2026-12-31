import { useMemo, useState } from 'react'
import { Activity, CheckCircle2, Repeat, ShieldCheck, Wallet } from 'lucide-react'
import { Badge, Button, Card } from '../common'
import { calculateFinancialHealthScore } from '../../services/financialHealthScore'
import { calculateSafeDailySpend } from '../../services/personalInsights'
import { calculateOnboardingProgress } from '../../services/onboardingProgress'
import { detectSubscriptions } from '../../services/subscriptionDetector'
import { buildMonthlyClosingReport } from '../../services/monthlyClosingReport'

const ICON_CHIP = {
  width: '34px',
  height: '34px',
  borderRadius: '10px',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  flexShrink: 0
}

function DashboardSmartWidgets({
  transactions = [],
  categories = [],
  budgets = [],
  goals = [],
  upcomingBills = [],
  selectedMonth,
  formatMoney,
  onNavigate
}) {
  const [todayDay] = useState(() => new Date().getUTCDate())

  const categoryNames = useMemo(() => {
    const map = {}
    for (const c of categories) {
      if (c?.id) map[c.id] = c.name
    }
    return map
  }, [categories])

  const closing = useMemo(() => buildMonthlyClosingReport({
    monthYear: selectedMonth,
    transactions,
    categoryNames
  }), [selectedMonth, transactions, categoryNames])

  const health = useMemo(() => {
    const withinLimitRatio = budgets.length > 0 ? 1 : 0.75
    return calculateFinancialHealthScore({
      savingsRatePercent: closing.savingsRate,
      budgetsWithinLimitRatio: withinLimitRatio,
      emergencyFundMonths: 0,
      debtToIncomePercent: closing.income > 0 ? Math.min((closing.expenses / closing.income) * 100, 100) : 0
    })
  }, [budgets.length, closing.expenses, closing.income, closing.savingsRate])

  const safeDaily = useMemo(() => {
    const billsSum = upcomingBills.reduce((sum, b) => sum + (Number(b.amount) || 0), 0)
    const daysRemaining = Math.max(30 - todayDay, 1)
    return calculateSafeDailySpend({
      availableBalance: closing.netResult,
      upcomingBills: billsSum,
      daysRemaining
    })
  }, [closing.netResult, todayDay, upcomingBills])

  const onboarding = useMemo(() => calculateOnboardingProgress({
    categoriesCount: categories.length,
    transactionsCount: transactions.length,
    budgetsCount: budgets.length,
    goalsCount: goals.length
  }), [categories.length, transactions.length, budgets.length, goals.length])

  const subscriptions = useMemo(() => {
    const detected = detectSubscriptions(transactions)
    const recurringCount = upcomingBills.length
    if (detected.count > 0) return detected
    if (recurringCount === 0) return detected
    const totalMonthly = upcomingBills.reduce((sum, b) => sum + (Number(b.amount) || 0), 0)
    return {
      count: recurringCount,
      totalMonthly,
      totalAnnual: totalMonthly * 12,
      priceIncreaseCount: 0,
      subscriptions: []
    }
  }, [transactions, upcomingBills])

  const statusMeta = {
    excellent: { label: 'Excelente', variant: 'success', color: 'var(--color-success)' },
    good: { label: 'Bom', variant: 'info', color: 'var(--color-primary)' },
    attention: { label: 'Atenção', variant: 'warning', color: 'var(--color-warning)' },
    critical: { label: 'Crítico', variant: 'danger', color: 'var(--color-danger)' }
  }
  const healthMeta = statusMeta[health.status] || statusMeta.attention

  return (
    <section className="section" aria-label="Inteligência financeira">
      <div className="section-header">
        <div>
          <h2 className="section-title">Inteligência financeira</h2>
          <p className="section-subtitle">Resumo automático com base nos seus dados</p>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: '16px' }}>
        <Card className="card-hover" style={{ padding: '20px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', marginBottom: '12px' }}>
            <span style={{ fontWeight: 600, fontSize: '0.9rem', color: 'var(--color-text-secondary)' }}>Saúde financeira</span>
            <span style={{ ...ICON_CHIP, background: 'rgba(59, 130, 246, 0.14)', color: healthMeta.color }}>
              <ShieldCheck size={17} aria-hidden="true" />
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '8px', marginBottom: '8px' }}>
            <strong style={{ fontSize: '1.65rem', letterSpacing: '-0.02em' }}>{health.totalScore}/100</strong>
            <Badge variant={healthMeta.variant} size="sm">{healthMeta.label}</Badge>
          </div>
          <div className="progress" style={{ height: '6px' }}>
            <div className="progress-fill normal" style={{ width: `${Math.min(health.totalScore, 100)}%`, background: healthMeta.color }} />
          </div>
        </Card>

        <Card className="card-hover" style={{ padding: '20px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', marginBottom: '12px' }}>
            <span style={{ fontWeight: 600, fontSize: '0.9rem', color: 'var(--color-text-secondary)' }}>Livre para gastar hoje</span>
            <span style={{ ...ICON_CHIP, background: safeDaily.isDeficit ? 'rgba(239, 68, 68, 0.14)' : 'rgba(16, 185, 129, 0.14)', color: safeDaily.isDeficit ? 'var(--color-danger)' : 'var(--color-success)' }}>
              <Wallet size={17} aria-hidden="true" />
            </span>
          </div>
          <strong style={{ display: 'block', fontSize: '1.65rem', letterSpacing: '-0.02em', marginBottom: '6px', color: safeDaily.isDeficit ? 'var(--color-danger)' : 'var(--color-text-primary)' }}>
            {formatMoney(safeDaily.safeDailySpend)}
          </strong>
          <p className="form-hint" style={{ margin: 0 }}>
            {safeDaily.isDeficit
              ? 'Atenção: contas superam o saldo do mês'
              : `Pelos próximos ${safeDaily.daysRemaining} dia(s)`}
          </p>
        </Card>

        <Card className="card-hover" style={{ padding: '20px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', marginBottom: '12px' }}>
            <span style={{ fontWeight: 600, fontSize: '0.9rem', color: 'var(--color-text-secondary)' }}>Assinaturas detectadas</span>
            <span style={{ ...ICON_CHIP, background: 'rgba(139, 92, 246, 0.14)', color: '#a78bfa' }}>
              <Repeat size={17} aria-hidden="true" />
            </span>
          </div>
          <strong style={{ display: 'block', fontSize: '1.65rem', letterSpacing: '-0.02em', marginBottom: '6px' }}>
            {subscriptions.count}
          </strong>
          <p className="form-hint" style={{ margin: 0 }}>
            {subscriptions.count > 0
              ? `${formatMoney(subscriptions.totalMonthly)}/mês · ${formatMoney(subscriptions.totalAnnual)}/ano`
              : 'Nenhuma assinatura recorrente detectada'}
          </p>
        </Card>

        <Card className="card-hover" style={{ padding: '20px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', marginBottom: '12px' }}>
            <span style={{ fontWeight: 600, fontSize: '0.9rem', color: 'var(--color-text-secondary)' }}>Fechamento do mês</span>
            <span style={{ ...ICON_CHIP, background: closing.savingsRate >= 0 ? 'rgba(16, 185, 129, 0.14)' : 'rgba(239, 68, 68, 0.14)', color: closing.savingsRate >= 0 ? 'var(--color-success)' : 'var(--color-danger)' }}>
              <Activity size={17} aria-hidden="true" />
            </span>
          </div>
          <strong style={{ display: 'block', fontSize: '1.65rem', letterSpacing: '-0.02em', marginBottom: '6px', color: closing.savingsRate >= 0 ? 'var(--color-success)' : 'var(--color-danger)' }}>
            {closing.savingsRate.toLocaleString('pt-BR')}%
          </strong>
          <p className="form-hint" style={{ margin: 0 }}>Taxa de poupança em {selectedMonth}</p>
        </Card>
      </div>

      {!onboarding.isComplete && (
        <div style={{ marginTop: '16px' }}>
          <Card style={{ padding: '20px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', marginBottom: '10px' }}>
              <span style={{ fontWeight: 600, fontSize: '0.95rem' }}>Primeiros passos ({onboarding.progressPercent}%)</span>
              <span style={{ ...ICON_CHIP, background: 'rgba(16, 185, 129, 0.14)', color: 'var(--color-success)' }}>
                <CheckCircle2 size={17} aria-hidden="true" />
              </span>
            </div>
            <div className="progress" style={{ height: '6px', marginBottom: '12px' }}>
              <div className="progress-fill normal" style={{ width: `${onboarding.progressPercent}%` }} />
            </div>
            <ul style={{ margin: 0, paddingLeft: '1.1rem', fontSize: '0.875rem', display: 'grid', gap: '4px', color: 'var(--color-text-secondary)' }}>
              {onboarding.steps.map((step) => (
                <li
                  key={step.id}
                  style={{ opacity: step.completed ? 0.55 : 1, textDecoration: step.completed ? 'line-through' : 'none' }}
                >
                  {step.label}
                </li>
              ))}
            </ul>
            {onNavigate && (
              <div style={{ marginTop: '12px' }}>
                <Button variant="secondary" size="sm" onClick={() => onNavigate('goals')}>
                  Ver metas
                </Button>
              </div>
            )}
          </Card>
        </div>
      )}
    </section>
  )
}

export default DashboardSmartWidgets
