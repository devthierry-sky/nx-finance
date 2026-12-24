import { useEffect, useState } from 'react'
import { NxBrandLogo } from '../../components/common/NxBrandLogo'
import { Button } from '../../components/common/Button'
import { useSession } from '../../context/sessionContext'
import './auth.css'
import '../../App.css'

export function LoginPage() {
  const { login, loading, authenticated } = useSession()
  const [error, setError] = useState(null)

  useEffect(() => {
    // Se já autenticado, redireciona para o dashboard
    if (authenticated) {
      window.location.href = '/'
      return
    }

    const params = new URLSearchParams(window.location.search)
    const errorCode = params.get('error')
    if (errorCode) {
      const messages = {
        auth_expired: 'Sua sessão expirou. Entre novamente.',
        auth_failed: 'Não foi possível validar sua entrada. Tente novamente.',
        OIDC_INVALID_STATE: 'Requisição inválida. Tente entrar novamente.',
        OIDC_INVALID_NONCE: 'Requisição inválida. Tente entrar novamente.',
        OIDC_INVALID_ISSUER: 'Provedor de identidade inválido.',
        OIDC_INVALID_AUDIENCE: 'Provedor de identidade inválido.',
        OIDC_TOKEN_EXPIRED: 'Sessão do provedor expirada. Tente novamente.',
        OIDC_NOT_CONFIGURED: 'Provedor de autenticação não configurado.',
        INVALID_RETURN_TO: 'URL de retorno inválida.'
      }
      setError(messages[errorCode] || 'Erro ao autenticar. Tente novamente.')
    }
  }, [authenticated])

  if (authenticated) return null

  return (
    <div className="auth-page">
      <main className="auth-main">
        <div className="auth-brand">
          <NxBrandLogo size={36} showBadge={true} badgeText="360°" />
        </div>

        <h1 className="auth-title">Entrar no NX FINANCE</h1>
        <p className="auth-subtitle">
          Acesse suas finanças com segurança usando sua conta conectada.
        </p>

        {error && (
          <div className="auth-error" role="alert" aria-live="assertive">
            {error}
          </div>
        )}

        <Button
          variant="primary"
          onClick={login}
          disabled={loading}
          className="auth-login-btn"
        >
          {loading ? 'Redirecionando com segurança…' : 'Continuar com sua conta'}
        </Button>

        <p className="auth-note">
          Primeiro acesso? Sua conta será criada automaticamente ao continuar.
        </p>

        <p className="auth-legal">
          Ao continuar, você concorda com os{' '}
          <a href="/termos">Termos de Uso</a> e a{' '}
          <a href="/privacidade">Política de Privacidade</a>.
        </p>
      </main>
    </div>
  )
}

export default LoginPage
