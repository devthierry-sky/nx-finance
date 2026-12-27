import { CalendarDays, ChevronLeft, ChevronRight, History } from 'lucide-react'
import { getCurrentMonthYear } from '../../utils/formatters'
import { shiftMonth } from '../../services/dashboardSummary'
import MonthSelector from './MonthSelector'

function DashboardPeriodToolbar({ month, onChange }) {
  const currentMonth = getCurrentMonthYear()
  const isCurrentMonth = month === currentMonth

  return (
    <div className="dashboard-toolbar" role="group" aria-label="Filtro de período">
      <div className="dashboard-toolbar-heading">
        <span className="dashboard-toolbar-label">
          <CalendarDays size={15} strokeWidth={2} aria-hidden="true" />
          Período
        </span>
        <span
          className={`period-badge ${isCurrentMonth ? 'is-current' : 'is-history'}`}
          role="status"
          aria-live="polite"
        >
          {isCurrentMonth ? (
            <>
              <CalendarDays size={13} strokeWidth={2} aria-hidden="true" />
              Mês atual
            </>
          ) : (
            <>
              <History size={13} strokeWidth={2} aria-hidden="true" />
              Visualizando histórico
            </>
          )}
        </span>
      </div>

      <div className="dashboard-period-controls">
        {!isCurrentMonth && (
          <button
            type="button"
            className="btn btn-secondary btn-sm period-current-button"
            onClick={() => onChange?.(currentMonth)}
          >
            Mês atual
          </button>
        )}

        <button
          type="button"
          className="period-nav-button"
          onClick={() => onChange?.(shiftMonth(month, -1))}
          aria-label="Mês anterior"
          title="Mês anterior"
        >
          <ChevronLeft size={17} strokeWidth={2} aria-hidden="true" />
        </button>

        <MonthSelector month={month} onChange={onChange} />

        <button
          type="button"
          className="period-nav-button"
          onClick={() => onChange?.(shiftMonth(month, 1))}
          aria-label="Próximo mês"
          title="Próximo mês"
        >
          <ChevronRight size={17} strokeWidth={2} aria-hidden="true" />
        </button>

      </div>
    </div>
  )
}

export default DashboardPeriodToolbar
