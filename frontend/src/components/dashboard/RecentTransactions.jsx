import { useMemo } from 'react'
import { ArrowUpDown, LineChart, TrendingDown, TrendingUp } from 'lucide-react'
import { TypeBadge } from '../common'
import { formatDate } from '../../utils/formatters'
import '../../App.css'

const TYPE_ICONS = {
  income: TrendingUp,
  expense: TrendingDown,
  investment: LineChart
}

const VALUE_SIGNS = {
  income: '+',
  expense: '−',
  investment: ''
}

function RecentTransactions({
  transactions,
  categories,
  formatMoney = String,
  onViewAll,
  onNewTransaction
}) {
  const list = transactions || []
  const formatValue = typeof formatMoney === 'function' ? formatMoney : String
  const categoryNames = useMemo(
    () => new Map((categories || []).map(category => [category.id, category.name])),
    [categories]
  )

  return (
    <div className="recent-transactions-card">
      <div className="recent-transactions-header">
        <div>
          <h2 id="recent-transactions-title" className="section-title">Movimentações do mês</h2>
          <p className="section-subtitle">Últimos lançamentos do período selecionado</p>
        </div>
        {onViewAll && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={onViewAll}>
            Ver todas
          </button>
        )}
      </div>

      {list.length === 0 ? (
        <div className="empty-state recent-empty">
          <div className="empty-state-icon" aria-hidden="true">
            <ArrowUpDown size={28} strokeWidth={1.5} />
          </div>
          <h3 className="empty-state-title">Nenhuma movimentação neste mês</h3>
          <p className="empty-state-description">
            Registre receitas e despesas para acompanhar o período selecionado.
          </p>
          {onNewTransaction && (
            <button type="button" className="btn btn-primary btn-sm" onClick={onNewTransaction}>
              Nova movimentação
            </button>
          )}
        </div>
      ) : (
        <ul className="recent-list" role="list">
          {list.map((transaction) => {
            const Icon = TYPE_ICONS[transaction.type] || ArrowUpDown
            const categoryName = categoryNames.get(transaction.categoryId) || 'Sem categoria'
            return (
              <li key={transaction.id} className="recent-item">
                <span className={`recent-item-icon is-${transaction.type}`} aria-hidden="true">
                  <Icon size={17} strokeWidth={2} />
                </span>

                <div className="recent-item-main">
                  <p className="recent-item-description">
                    {transaction.description || 'Sem descrição'}
                  </p>
                  <div className="recent-item-meta">
                    <span>{formatDate(transaction.date)}</span>
                    <span aria-hidden="true">•</span>
                    <span>{categoryName}</span>
                    <span aria-hidden="true">•</span>
                    <TypeBadge type={transaction.type} />
                  </div>
                </div>

                <span className={`recent-item-value transaction-value-${transaction.type}`}>
                  {VALUE_SIGNS[transaction.type] || ''}
                  {formatValue(transaction.amount)}
                </span>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

export default RecentTransactions
