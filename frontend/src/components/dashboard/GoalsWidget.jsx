import { useMemo } from 'react'
import { Target } from 'lucide-react'
import { getGoalProgress } from '../../services/calculations'
import { formatDate } from '../../utils/formatters'

function GoalsWidget({ goals, formatMoney = String, onManage }) {
  const goalsWithProgress = useMemo(() => getGoalProgress(goals || []), [goals])
  const formatValue = typeof formatMoney === 'function' ? formatMoney : String

  const totalCurrent = goalsWithProgress.reduce((sum, goal) => sum + goal.currentAmount, 0)
  const totalTarget = goalsWithProgress.reduce((sum, goal) => sum + goal.targetAmount, 0)
  const completedCount = goalsWithProgress.filter(goal => goal.isCompleted).length
  const visibleGoals = goalsWithProgress.slice(0, 3)

  return (
    <div className="widget-card goals-widget">
      <div className="widget-card-header">
        <div className="widget-title-group">
          <span className="widget-icon is-goal" aria-hidden="true">
            <Target size={18} strokeWidth={2} />
          </span>
          <div>
            <h3 className="widget-title">Metas</h3>
            <p className="widget-subtitle">Progresso dos seus objetivos</p>
          </div>
        </div>
        {onManage && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={onManage}>
            Gerenciar
          </button>
        )}
      </div>

      {goalsWithProgress.length === 0 ? (
        <div className="widget-empty">
          <span className="widget-empty-icon" aria-hidden="true">
            <Target size={26} strokeWidth={1.5} />
          </span>
          <h4 className="widget-empty-title">Nenhuma meta cadastrada</h4>
          <p className="widget-empty-description">
            Defina objetivos financeiros para acompanhar o progresso mês a mês.
          </p>
          {onManage && (
            <button type="button" className="btn btn-primary btn-sm" onClick={onManage}>
              Criar meta
            </button>
          )}
        </div>
      ) : (
        <>
          <p className="widget-summary-line">
            {completedCount} de {goalsWithProgress.length} {goalsWithProgress.length === 1 ? 'meta concluída' : 'metas concluídas'}
            {' · '}
            {formatValue(totalCurrent)} de {formatValue(totalTarget)}
          </p>

          <ul className="goal-widget-list" role="list">
            {visibleGoals.map((goal) => {
              const progress = Math.max(0, Math.min(goal.percentage, 100))
              return (
                <li key={goal.id} className="goal-widget-item">
                  <div className="goal-widget-top">
                    <span className="goal-widget-name">{goal.name}</span>
                    <span className={`goal-widget-percent ${goal.isCompleted ? 'is-complete' : ''}`}>
                      {goal.percentage}%
                    </span>
                  </div>
                  <div
                    className="progress goal-widget-progress"
                    role="progressbar"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={progress}
                    aria-label={`Progresso da meta ${goal.name}: ${goal.percentage}%`}
                  >
                    <div
                      className={`progress-fill ${goal.isCompleted ? 'normal' : 'goal-fill'}`}
                      style={{ width: `${progress}%` }}
                    />
                  </div>
                  <div className="goal-widget-meta">
                    <span>{formatValue(goal.currentAmount)} de {formatValue(goal.targetAmount)}</span>
                    {goal.deadline && <span>Prazo: {formatDate(goal.deadline)}</span>}
                  </div>
                </li>
              )
            })}
          </ul>

          {goalsWithProgress.length > visibleGoals.length && (
            <p className="widget-more-note">
              +{goalsWithProgress.length - visibleGoals.length} {goalsWithProgress.length - visibleGoals.length === 1 ? 'meta adicional' : 'metas adicionais'}
            </p>
          )}
        </>
      )}
    </div>
  )
}

export default GoalsWidget
