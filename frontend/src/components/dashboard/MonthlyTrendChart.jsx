import { getMonthShortName, parseMonthYear } from '../../utils/formatters'

function formatMonthLabel(month) {
  const { year, month: monthNumber } = parseMonthYear(month)
  return `${getMonthShortName(monthNumber)}/${String(year).slice(-2)}`
}

function MonthlyTrendChart({ trend, formatMoney = String, onSelectMonth }) {
  const items = Array.isArray(trend) ? trend : []
  const formatValue = typeof formatMoney === 'function' ? formatMoney : String
  const maxValue = Math.max(
    1,
    ...items.flatMap(item => [Number(item.income) || 0, Number(item.expense) || 0])
  )

  return (
    <section className="section monthly-trend-section" aria-labelledby="monthly-trend-title">
      <div className="section-header">
        <div>
          <h2 id="monthly-trend-title" className="section-title">Tendência de {items.length || 12} meses</h2>
          <p className="section-subtitle">Receitas e despesas ao longo do período</p>
        </div>
        <div className="trend-legend" aria-label="Legenda do gráfico">
          <span className="trend-legend-item">
            <span className="trend-legend-dot is-income" aria-hidden="true" />
            Receitas
          </span>
          <span className="trend-legend-item">
            <span className="trend-legend-dot is-expense" aria-hidden="true" />
            Despesas
          </span>
        </div>
      </div>

      <div className="trend-card">
        {items.length === 0 ? (
          <p className="trend-empty">Sem dados suficientes para montar a tendência.</p>
        ) : (
          <div className="trend-bars" role="group" aria-label="Receitas e despesas por mês">
            {items.map((item) => {
              const income = Number(item.income) || 0
              const expense = Number(item.expense) || 0
              const balance = Number(item.balance) || income - expense
              const incomeHeight = income > 0 ? Math.max((income / maxValue) * 100, 3) : 0
              const expenseHeight = expense > 0 ? Math.max((expense / maxValue) * 100, 3) : 0
              const label = formatMonthLabel(item.month)
              const ariaLabel = `${label}: receitas ${formatValue(income)}, despesas ${formatValue(expense)}, saldo ${formatValue(balance)}`

              return (
                <button
                  key={item.month}
                  className="trend-month"
                  aria-label={ariaLabel}
                  title={`Ver movimentações de ${label}`}
                  type="button"
                  onClick={() => onSelectMonth?.(item.month)}
                >
                  <div className="trend-tooltip" aria-hidden="true">
                    <span className="trend-tooltip-row">
                      <span className="trend-legend-dot is-income" />
                      {formatValue(income)}
                    </span>
                    <span className="trend-tooltip-row">
                      <span className="trend-legend-dot is-expense" />
                      {formatValue(expense)}
                    </span>
                  </div>

                  <div className="trend-columns" aria-hidden="true">
                    <div className="trend-bar-track">
                      <div
                        className="trend-bar-fill is-income"
                        style={{ height: `${incomeHeight}%` }}
                      />
                    </div>
                    <div className="trend-bar-track">
                      <div
                        className="trend-bar-fill is-expense"
                        style={{ height: `${expenseHeight}%` }}
                      />
                    </div>
                  </div>

                  <span className="trend-month-label" aria-hidden="true">{label}</span>
                </button>
              )
            })}
          </div>
        )}
      </div>
    </section>
  )
}

export default MonthlyTrendChart
