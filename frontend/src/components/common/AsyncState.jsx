import { AlertTriangle } from 'lucide-react'
import { Button } from './Button'
import { Card } from './Card'

export function LoadingState({ label = 'Carregando dados…', centered = false }) {
  return (
    <div className={`state-loading${centered ? ' state-loading-centered' : ''}`} role="status" aria-live="polite">
      <span className="state-spinner" aria-hidden="true" />
      <p>{label}</p>
    </div>
  )
}

export function ErrorState({
  title = 'Não foi possível carregar os dados',
  message,
  onRetry
}) {
  return (
    <Card className="empty-state" role="alert">
      <div className="empty-state-icon" aria-hidden="true">
        <AlertTriangle size={28} strokeWidth={1.5} />
      </div>
      <h3 className="empty-state-title">{title}</h3>
      <p className="empty-state-description">
        {message || 'Verifique se o servidor está disponível e tente novamente.'}
      </p>
      {onRetry && (
        <Button variant="primary" onClick={onRetry}>
          Tentar novamente
        </Button>
      )}
    </Card>
  )
}
