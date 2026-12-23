import { Component } from 'react'
import { AlertTriangle } from 'lucide-react'
import { Button } from './Button'

/**
 * Captura erros de renderização para não deixar a aplicação em tela branca.
 * Use `key` para reiniciar o boundary ao trocar de página.
 */
export class ErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { hasError: false, error: null }
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error }
  }

  componentDidCatch(error, info) {
    console.error('ErrorBoundary capturou um erro:', error, info)
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null })
    this.props.onReset?.()
  }

  render() {
    if (!this.state.hasError) return this.props.children

    if (this.props.fallback) {
      return this.props.fallback({ error: this.state.error, reset: this.handleReset })
    }

    return (
      <div className="error-boundary" role="alert">
        <div className="error-boundary-card">
          <span className="error-boundary-icon" aria-hidden="true">
            <AlertTriangle size={26} strokeWidth={2} />
          </span>
          <h2 className="error-boundary-title">Algo deu errado</h2>
          <p className="error-boundary-description">
            Não foi possível exibir esta parte do Monevo. Seus dados continuam
            salvos no servidor.
          </p>
          {this.state.error?.message && (
            <code className="error-boundary-details">{this.state.error.message}</code>
          )}
          <div className="error-boundary-actions">
            <Button variant="secondary" onClick={this.handleReset}>
              Tentar novamente
            </Button>
            <Button variant="primary" onClick={() => window.location.reload()}>
              Recarregar página
            </Button>
          </div>
        </div>
      </div>
    )
  }
}

export default ErrorBoundary
