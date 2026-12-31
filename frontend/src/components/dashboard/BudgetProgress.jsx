import { AlertTriangle, Wallet } from 'lucide-react'
import { Button } from '../common'
import '../../App.css'

function BudgetProgress({ budgets, totalLimit, totalSpent, currencyFormatter, onManage }) {
  const safeBudgets = budgets || []

  if (safeBudgets.length === 0) {
    return (
      <div className="empty-state budget-empty-state">
        <div className="empty-state-icon" aria-hidden="true">
          <Wallet size={28} strokeWidth={1.5} />
        </div>
        <h3 className="empty-state-title">Nenhum orçamento definido</h3>
        <p className="empty-state-description">
          Crie orçamentos na página de Orçamentos para acompanhar seus gastos por categoria.
        </p>
        {onManage && (
          <Button variant="primary" size="sm" onClick={onManage}>
            Criar orçamento
          </Button>
        )}
      </div>
    )
  }

  const overallPercentage = totalLimit > 0 ? Math.round((totalSpent / totalLimit) * 100) : 0
  const overallStatus = overallPercentage >= 80 ? 'danger' : overallPercentage >= 50 ? 'warning' : 'normal'
  const totalRemaining = totalLimit - totalSpent
  const overLimitCount = safeBudgets.filter(budget => Number(budget.percentage) >= 100).length
  const nearLimitCount = safeBudgets.filter(
    budget => Number(budget.percentage) >= 80 && Number(budget.percentage) < 100
  ).length
  const riskyCount = overLimitCount + nearLimitCount

  return (
    <>
      <div className="budget-overview">
        <div className="budget-overview-card">
          {riskyCount > 0 && (
            <div
              className={`budget-risk-banner is-${overLimitCount > 0 ? 'danger' : 'warning'}`}
              role="status"
            >
              <AlertTriangle size={16} strokeWidth={2} aria-hidden="true" />
              <span>
                {overLimitCount > 0
                  ? `${overLimitCount} ${overLimitCount === 1 ? 'orçamento excedido' : 'orçamentos excedidos'}${nearLimitCount > 0 ? ` · ${nearLimitCount} próximo${nearLimitCount === 1 ? '' : 's'} do limite` : ''}`
                  : `${nearLimitCount} ${nearLimitCount === 1 ? 'orçamento próximo' : 'orçamentos próximos'} do limite`}
              </span>
            </div>
          )}

          <div className="budget-info-grid">
            <div className="budget-info-item">
              <span className="budget-info-label">Total orçado</span>
              <span className="budget-info-value">{currencyFormatter(totalLimit)}</span>
            </div>
            <div className="budget-info-item">
              <span className="budget-info-label">Total gasto</span>
              <span className={`budget-info-value${overallStatus === 'danger' ? ' is-over-limit' : ''}`}>
                {currencyFormatter(totalSpent)}
              </span>
            </div>
            <div className="budget-info-item">
              <span className="budget-info-label">Disponível</span>
              <span className="budget-info-value">{currencyFormatter(totalRemaining)}</span>
            </div>
          </div>
          <div className="budget-progress-block">
            <div className="budget-progress-labels">
              <span>Consumo do orçamento</span>
              <strong className={overallStatus}>{overallPercentage}%</strong>
            </div>
            <div
              className="progress budget-progress"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.min(overallPercentage, 100)}
              aria-label="Consumo do orçamento total"
            >
              <div
                className={`progress-fill ${overallStatus}`}
                style={{ width: `${Math.min(overallPercentage, 100)}%` }}
              />
            </div>
          </div>
          <p className={`budget-progress-text ${overallStatus}`}>
            {overallPercentage >= 100
              ? `${currencyFormatter(totalSpent - totalLimit)} acima do orçamento total`
              : `${currencyFormatter(totalRemaining)} disponíveis no total`}
          </p>
        </div>
      </div>

      <div className="budget-detail-grid">
        {safeBudgets.map((budget) => (
          <div key={budget.id} className="budget-detail-card">
            <div className="budget-detail-header">
              <h3 className="budget-detail-title">{budget.categoryName}</h3>
              {budget.percentage >= 80 && (
                <span className={`budget-detail-alert ${budget.status === 'normal' ? '' : budget.status}`}>
                  {budget.percentage >= 100 ? 'Limite excedido' : 'Próximo do limite'}
                </span>
              )}
            </div>
            <div className="budget-detail-stats">
              <div className="budget-detail-stat">
                <span className="budget-detail-stat-label">Gasto</span>
                <span className={`budget-detail-stat-value${budget.status === 'danger' ? ' is-over-limit' : ''}`}>
                  {currencyFormatter(budget.spent)}
                </span>
              </div>
              <div className="budget-detail-stat">
                <span className="budget-detail-stat-label">Limite</span>
                <span className="budget-detail-stat-value">{currencyFormatter(budget.limit)}</span>
              </div>
            </div>
            <div className="budget-detail-progress">
              <div className="budget-detail-progress-labels">
                <span>Consumo do limite</span>
                <strong className={budget.status}>{budget.percentage}%</strong>
              </div>
              <div
                className="progress budget-detail-progress-bar"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.min(budget.percentage, 100)}
                aria-label={`Consumo do orçamento de ${budget.categoryName}`}
              >
                <div
                  className={`progress-fill ${budget.status}`}
                  style={{ width: `${Math.min(budget.percentage, 100)}%` }}
                />
              </div>
            </div>
            <p className={`budget-detail-remaining ${budget.status}`}>
              {budget.percentage >= 100
                ? `${currencyFormatter(budget.spent - budget.limit)} acima do limite`
                : `${currencyFormatter(budget.remaining)} disponíveis`}
            </p>
          </div>
        ))}
      </div>
    </>
  )
}

export default BudgetProgress
