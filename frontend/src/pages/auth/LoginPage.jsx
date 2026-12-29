import { useEffect, useState } from 'react'
import { AlertCircle, ArrowLeft, ArrowRight, Check } from 'lucide-react'
import { NxBrandLogo } from '../../components/common/NxBrandLogo'
import { Button } from '../../components/common/Button'
import FoilDrift from '../../components/ui/FoilDrift'
import { useSession } from '../../context/sessionState.js'
import { apiClient } from '../../services/api/apiClient.js'
import './auth.css'
import '../../App.css'

export function LoginPage() {
  const { login, loading, authenticated } = useSession()
  const [error, setError] = useState(() => {
    const errorCode = new URLSearchParams(window.location.search).get('error')
    const messages = {
      auth_expired: 'Sua sessão expirou. Entre novamente.',
      auth_failed: 'Não foi possível validar sua entrada. Tente novamente.',
      OIDC_INVALID_STATE: 'Requisição inválida. Tente entrar novamente.',
      OIDC_INVALID_NONCE: 'Requisição inválida. Tente entrar novamente.',
      OIDC_INVALID_ISSUER: 'Provedor de identidade inválido.',
      OIDC_INVALID_AUDIENCE: 'Provedor de identidade inválido.',
      OIDC_TOKEN_EXPIRED: 'Sessão do provedor expirada. Tente novamente.',
      OIDC_NOT_CONFIGURED: 'O login ainda não foi ativado neste servidor. Se você é o administrador, configure o provedor de autenticação (OIDC) no backend.',
      INVALID_RETURN_TO: 'URL de retorno inválida.'
    }
    return errorCode ? messages[errorCode] || 'Erro ao autenticar. Tente novamente.' : null
  })
  const [authMode, setAuthMode] = useState(() => {
    if (new URLSearchParams(window.location.search).has('resetToken')) return 'reset'
    const mode = new URLSearchParams(window.location.search).get('mode')
    return mode === 'register' ? 'register' : 'login'
  })
  const [statusNotice, setStatusNotice] = useState(null)
  const [email, setEmail] = useState('')
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [mfaRequired, setMfaRequired] = useState(() => new URLSearchParams(window.location.search).get('mfa') === '1')
  const [totpCode, setTotpCode] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [googleEnabled, setGoogleEnabled] = useState(false)
  const [providersLoading, setProvidersLoading] = useState(true)

  useEffect(() => {
    let active = true
    apiClient.get('/auth/providers')
      .then((providers) => {
        if (active) setGoogleEnabled(Boolean(providers.google))
      })
      .catch(() => {
        if (active) setGoogleEnabled(false)
      })
      .finally(() => {
        if (active) setProvidersLoading(false)
      })
    return () => { active = false }
  }, [])

  useEffect(() => {
    const token = new URLSearchParams(window.location.search).get('verifyEmail')
    if (!token) return
    let active = true
    apiClient.post('/auth/verification/confirm', { token })
      .then(() => { if (active) setStatusNotice('E-mail confirmado. Agora você pode entrar e contratar seu plano.') })
      .catch((verifyError) => { if (active) setError(verifyError?.message || 'Este link de confirmação expirou ou já foi usado.') })
      .finally(() => {
        const url = new URL(window.location.href)
        url.searchParams.delete('verifyEmail')
        window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`)
      })
    return () => { active = false }
  }, [])

  const goToApp = () => {
    const requested = new URLSearchParams(window.location.search).get('returnTo')
    const target = requested && !requested.startsWith('/onboarding') && requested.startsWith('/') &&
      !requested.startsWith('//') && !requested.includes('\\') ? requested : '/app'
    window.location.assign(target)
  }

  const submitPasswordAuth = async (event) => {
    event.preventDefault()
    setError(null)
    if ((authMode === 'register' || authMode === 'reset') && password !== confirmPassword) {
      setError('As senhas não coincidem.')
      return
    }
    setSubmitting(true)
    try {
      if (mfaRequired) {
        await apiClient.post('/auth/totp/challenge', { code: totpCode })
        const url = new URL(window.location.href)
        url.searchParams.delete('mfa')
        window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`)
        goToApp()
        return
      }
      if (authMode === 'forgot') {
        await apiClient.post('/auth/password/reset/request', { email: email.trim() })
        setStatusNotice('Se existir uma conta para esse e-mail, enviaremos um link de redefinição.')
        return
      }
      if (authMode === 'reset') {
        const token = new URLSearchParams(window.location.search).get('resetToken')
        await apiClient.post('/auth/password/reset', { token, password })
        const url = new URL(window.location.href)
        url.searchParams.delete('resetToken')
        window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`)
        setAuthMode('login')
        setPassword('')
        setConfirmPassword('')
        setStatusNotice('Senha atualizada. Entre com a nova senha.')
        return
      }
      const result = await apiClient.post(authMode === 'register' ? '/auth/register' : '/auth/password', { ...(authMode === 'register' ? { name: name.trim() } : {}), email: email.trim(), password })
      if (result.mfaRequired) {
        setMfaRequired(true)
        setPassword('')
        setTotpCode('')
        setStatusNotice('Digite o código atual do seu aplicativo autenticador.')
        return
      }
      if (result.verificationRequired) {
        setAuthMode('login')
        setStatusNotice('Enviamos um link de confirmação para seu e-mail. Confirme o endereço antes de entrar.')
        return
      }
      goToApp()
    } catch (authError) {
      setError(authError?.message || 'Não foi possível autenticar. Tente novamente.')
    } finally {
      setSubmitting(false)
    }
  }

  const resendVerification = async () => {
    setSubmitting(true)
    setError(null)
    try {
      await apiClient.post('/auth/verification/request', { email: email.trim() })
      setStatusNotice('Se a conta ainda precisar de confirmação, enviaremos um novo link.')
    } catch (requestError) {
      setError(requestError?.message || 'Não foi possível enviar o link de confirmação.')
    } finally {
      setSubmitting(false)
    }
  }

  useEffect(() => {
    if (authenticated) {
      const requested = new URLSearchParams(window.location.search).get('returnTo')
      const target =
        requested && !requested.startsWith('/onboarding') && requested.startsWith('/') && !requested.startsWith('//') && !requested.includes('\\')
          ? requested
          : '/app'
    window.location.assign(target)
      return
    }

  }, [authenticated])

  if (authenticated) return null

  return (
    <div className="auth-page">
      <FoilDrift
        background="transparent"
        density={6000}
        style={{
          position: 'fixed',
          inset: 0,
          width: '100%',
          height: '100%',
          zIndex: 0,
          pointerEvents: 'none',
          opacity: 0.55,
        }}
      />

      <a href="/" className="auth-back-link">
        <ArrowLeft size={16} aria-hidden="true" />
        <span>Voltar ao início</span>
      </a>

      <main className={`auth-main ${authMode === 'register' ? 'auth-main-wide' : ''}`}>
        <div className="auth-form-col">
          <div className="auth-brand">
            <NxBrandLogo size={36} />
          </div>

          <h1 className="auth-title">
            {authMode === 'register' ? 'Criar conta no NX FINANCE' : 'Entrar no NX FINANCE'}
          </h1>
          <p className="auth-subtitle">
            {authMode === 'register'
              ? 'Comece agora e tenha controle total das suas finanças em reais.'
              : 'Acesse suas finanças com segurança usando sua conta conectada.'}
          </p>

          {error && (
            <div className="auth-error" role="alert" aria-live="assertive">
              <AlertCircle size={18} className="auth-error-icon" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}
          {statusNotice && <p className="form-hint" role="status">{statusNotice}</p>}

          {!mfaRequired && !['forgot', 'reset'].includes(authMode) && <button
            type="button"
            onClick={login}
            disabled={loading || submitting || providersLoading || !googleEnabled}
            className="auth-google-btn"
            aria-describedby={!googleEnabled && !providersLoading ? 'auth-google-status' : undefined}
          >
            <span className="auth-google-mark" aria-hidden="true">G</span>
            {providersLoading ? 'Verificando Google…' : 'Continuar com Google'}
          </button>}


          {!mfaRequired && !['forgot', 'reset'].includes(authMode) && <div className="auth-divider" aria-hidden="true"><span>ou use seu e-mail</span></div>}

          <form className="auth-form" onSubmit={submitPasswordAuth}>
            {!mfaRequired && authMode === 'register' && <label className="auth-field">
              <span>Nome</span>
              <input type="text" name="name" autoComplete="name" placeholder="Seu nome" value={name} onChange={event => setName(event.target.value)} minLength={2} maxLength={80} required />
            </label>}
            {mfaRequired ? <label className="auth-field">
              <span>Código do aplicativo ou código de emergência</span>
              <input type="text" inputMode="text" autoComplete="one-time-code" value={totpCode} onChange={event => setTotpCode(event.target.value.toUpperCase().replace(/[^A-F0-9-]/g, '').slice(0, 19))} minLength={6} maxLength={19} pattern="(?:[0-9]{6}|[A-F0-9]{4}(?:-[A-F0-9]{4}){3})" required autoFocus />
              <small>Use o código temporário ou um código de recuperação (cada código de recuperação funciona uma única vez).</small>
            </label> : authMode !== 'reset' && <label className="auth-field">
              <span>E-mail</span>
              <input
                type="email"
                name="email"
                autoComplete="email"
                placeholder="voce@exemplo.com"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                maxLength={254}
                required
              />
            </label>}
            {!mfaRequired && !['forgot'].includes(authMode) && <label className="auth-field">
              <span>{authMode === 'reset' ? 'Nova senha' : 'Senha'}</span>
              <input
                type="password"
                name="password"
                autoComplete={authMode === 'login' ? 'current-password' : 'new-password'}
                placeholder="••••••••••••"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                minLength={12}
                maxLength={128}
                required
              />
              {authMode !== 'login' && <small>Use pelo menos 12 caracteres.</small>}
            </label>}
            {!mfaRequired && (authMode === 'register' || authMode === 'reset') && (
              <label className="auth-field">
                <span>Confirmar senha</span>
                <input
                  type="password"
                  name="confirmPassword"
                  autoComplete="new-password"
                  placeholder="••••••••••••"
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  minLength={12}
                  maxLength={128}
                  required
                />
              </label>
            )}
            <Button
              variant="primary"
              type="submit"
              disabled={loading || submitting}
              className="auth-login-btn"
            >
              {submitting ? 'Aguarde…' : mfaRequired ? 'Verificar código' : authMode === 'register' ? 'Criar conta' : authMode === 'forgot' ? 'Enviar link' : authMode === 'reset' ? 'Atualizar senha' : 'Entrar com e-mail'}
              {!submitting && <ArrowRight size={17} aria-hidden="true" />}
            </Button>
          </form>

          {authMode === 'login' && <p className="auth-mode-switch">
            <button type="button" onClick={() => { setAuthMode('forgot'); setError(null); setStatusNotice(null) }}>Esqueci minha senha</button>
          </p>}

          {error && error.code === 'EMAIL_NOT_VERIFIED' && <Button variant="ghost" type="button" onClick={resendVerification} loading={submitting}>Reenviar confirmação</Button>}

          {['login', 'register'].includes(authMode) && <p className="auth-mode-switch">
            {authMode === 'register' ? 'Já tem uma conta?' : 'Ainda não tem uma conta?'}{' '}
            <button
              type="button"
              onClick={() => {
                setAuthMode(authMode === 'register' ? 'login' : 'register')
                setError(null)
                setStatusNotice(null)
                setConfirmPassword('')
              }}
            >
              {authMode === 'register' ? 'Entrar' : 'Criar conta'}
            </button>
          </p>}

          {['forgot', 'reset'].includes(authMode) && <p className="auth-mode-switch"><button type="button" onClick={() => { setAuthMode('login'); setError(null); setStatusNotice(null) }}>Voltar para entrar</button></p>}

          <p className="auth-legal">
            Ao continuar, você concorda com os{' '}
            <a href="/termos">Termos de Uso</a> e a{' '}
            <a href="/privacidade">Política de Privacidade</a>.
          </p>
        </div>

        {authMode === 'register' && (
          <aside className="auth-visual-panel" aria-hidden="true">
            <div className="auth-visual-glow" />
            <div className="auth-visual-card">
              <div className="auth-visual-header">
                <span className="auth-visual-header-left">
                  <span className="auth-visual-dot" />
                  <span>NX FINANCE · Dez 2026</span>
                </span>
                <span className="auth-visual-pill">Em tempo real</span>
              </div>

              <div className="auth-visual-balance">
                <span>Saldo disponível</span>
                <div className="auth-visual-balance-row">
                  <strong>R$ 14.820,45</strong>
                  <span className="auth-visual-delta">+12,4%</span>
                </div>
              </div>

              <div className="auth-visual-metrics">
                <div className="auth-visual-metric">
                  <span>Receitas</span>
                  <strong className="is-pos">+R$ 8.400,00</strong>
                </div>
                <div className="auth-visual-metric">
                  <span>Despesas</span>
                  <strong className="is-neg">-R$ 2.836,90</strong>
                </div>
              </div>

              <div className="auth-visual-chart">
                <div className="auth-visual-chart-head">
                  <span>Evolução patrimonial</span>
                  <span>Últimos 6 meses</span>
                </div>
                <div className="auth-visual-bars-grid">
                  <span style={{ height: '38%' }} />
                  <span style={{ height: '52%' }} />
                  <span style={{ height: '46%' }} />
                  <span style={{ height: '68%' }} />
                  <span style={{ height: '80%' }} />
                  <span className="is-active" style={{ height: '100%' }} />
                </div>
              </div>

              <div className="auth-visual-bars">
                <div className="auth-visual-bar-row">
                  <span>Orçamento mensal</span>
                  <span>68%</span>
                </div>
                <div className="auth-visual-track">
                  <div className="auth-visual-fill" style={{ width: '68%' }} />
                </div>
              </div>

              <div className="auth-visual-ledger">
                <div className="auth-visual-ledger-row">
                  <span>Tesouro Selic 2029</span>
                  <span className="is-info">+R$ 1.200,00</span>
                </div>
                <div className="auth-visual-ledger-row">
                  <span>Reserva de emergência</span>
                  <span className="is-pos">84% da meta</span>
                </div>
              </div>

              <ul className="auth-visual-perks">
                <li><Check size={14} /> Precisão em centavos (BRL)</li>
                <li><Check size={14} /> Metas, orçamentos e recorrências</li>
              </ul>
            </div>
          </aside>
        )}
      </main>
    </div>
  )
}

export default LoginPage
