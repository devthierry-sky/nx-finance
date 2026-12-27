import { useMemo, useState } from 'react'
import { BarChart } from 'lucide-react'
import { Card } from '../common'
import { getExpensesByCategory } from '../../services/calculations'
import '../../App.css'

const CHART_PALETTE = [
  '#f85149',
  '#ff7b72',
  '#db6d28',
  '#d29922',
  '#e3b341',
  '#a371f7',
  '#f778ba',
  '#58a6ff'
]

function ExpenseChart({ expenses, categories, currencyFormatter, onSelectCategory, onViewAll }) {
  const [groupMode, setGroupMode] = useState('category')

  const expensesByCategory = useMemo(() => {
    return getExpensesByCategory(expenses || [], categories || [])
  }, [expenses, categories])

  const expensesByOrigin = useMemo(() => {
    let recurring = 0
    let oneTime = 0
    for (const item of expenses || []) {
      const val = Number(item.amount) || 0
      if (item.recurringBillId) recurring += val
      else oneTime += val
    }
    return [
      { id: 'one-time', name: 'Avulsas / Cartão', total: oneTime },
      { id: 'recurring', name: 'Contas recorrentes', total: recurring }
    ].filter(g => g.total > 0)
  }, [expenses])

  const activeGroups = groupMode === 'origin' ? expensesByOrigin : expensesByCategory
  const totalExpenses = (expenses || []).reduce((sum, item) => sum + (Number(item.amount) || 0), 0)
  const maxValue = Math.max(...activeGroups.map(category => category.total), 0)

  if (expensesByCategory.length === 0) {
    return (
      <Card className="expense-chart">
        <div className="empty-state expense-chart-empty">
          <div className="empty-state-icon" aria-hidden="true">
            <BarChart size={28} strokeWidth={1.5} />
          </div>
          <h3 className="empty-state-title">Nenhuma despesa no período</h3>
          <p className="empty-state-description">
            Adicione despesas na página de Movimentações para ver o gráfico de distribuição.
          </p>
        </div>
      </Card>
    )
  }

  const topCategories = activeGroups.slice(0, 8)
  const totalLabel = currencyFormatter(totalExpenses)

  return (
    <Card className="expense-chart">
      <div className="expense-chart-header">
        <div>
          <p className="expense-chart-caption">Total de despesas no mês</p>
          <p className="expense-chart-total">{totalLabel}</p>
        </div>
        <div className="expense-chart-controls">
          <div className="expense-mode-pills" role="group" aria-label="Agrupamento de despesas">
            <button
              type="button"
              className={`expense-mode-pill ${groupMode === 'category' ? 'is-active' : ''}`}
              onClick={() => setGroupMode('category')}
            >
              Categoria
            </button>
            <button
              type="button"
              className={`expense-mode-pill ${groupMode === 'origin' ? 'is-active' : ''}`}
              onClick={() => setGroupMode('origin')}
            >
              Origem
            </button>
          </div>
          {onViewAll && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={onViewAll}>
              Ver todas
            </button>
          )}
        </div>
      </div>

      <div className="expense-chart-grid">
        <div className="expense-chart-bars" aria-hidden="true">
          {topCategories.map((category, index) => {
            const percentage = maxValue > 0 ? (category.total / maxValue) * 100 : 0
            const barHeight = Math.max(percentage, 3)
            const color = CHART_PALETTE[index % CHART_PALETTE.length]

            return (
              <div
                key={category.id}
                className="expense-chart-bar"
                style={{ '--bar-height': `${barHeight}%`, '--bar-color': color }}
              >
                <div className="expense-chart-bar-track">
                  <div
                    className="expense-chart-bar-column"
                    style={{
                      height: `${barHeight}%`,
                      background: color
                    }}
                  >
                    <div className="expense-chart-bar-tooltip">
                      {currencyFormatter(category.total)}
                    </div>
                  </div>
                </div>
                <span className="expense-chart-bar-label">
                  {category.name.length > 12 ? category.name.substring(0, 12) + '…' : category.name}
                </span>
              </div>
            )
          })}
        </div>

        <div className="expense-chart-legend" role="group" aria-label="Categorias de despesas">
          {topCategories.map((category, index) => {
            const categoryPercentage = totalExpenses > 0
              ? ((category.total / totalExpenses) * 100).toFixed(1)
              : '0.0'
            const color = CHART_PALETTE[index % CHART_PALETTE.length]
            const formattedValue = currencyFormatter(category.total)
            const content = (
              <>
                <span
                  className="expense-chart-legend-color"
                  style={{ background: color }}
                  aria-hidden="true"
                />
                <span className="expense-chart-legend-info">
                  <span className="expense-chart-legend-name">
                    <span className="expense-chart-legend-label">{category.name}</span>
                    <span className="expense-chart-legend-percent" style={{ color }}>
                      {categoryPercentage}%
                    </span>
                  </span>
                  <span className="expense-chart-legend-progress" aria-hidden="true">
                    <span
                      className="expense-chart-legend-progress-fill"
                      style={{
                        width: `${categoryPercentage}%`,
                        background: color
                      }}
                    />
                  </span>
                </span>
                <span className="expense-chart-legend-value">
                  {formattedValue}
                </span>
              </>
            )

            if (!onSelectCategory) {
              return (
                <div key={category.id} className="expense-chart-legend-item">
                  {content}
                </div>
              )
            }

            return (
              <button
                key={category.id}
                type="button"
                className="expense-chart-legend-item"
                onClick={() => onSelectCategory(category)}
                aria-label={`${category.name}: ${formattedValue} (${categoryPercentage}% das despesas). Ver movimentações da categoria`}
              >
                {content}
              </button>
            )
          })}

          {expensesByCategory.length > 8 && (
            <p className="expense-chart-more">
              +{expensesByCategory.length - 8} categorias adicionais
            </p>
          )}
        </div>
      </div>
    </Card>
  )
}

export default ExpenseChart
