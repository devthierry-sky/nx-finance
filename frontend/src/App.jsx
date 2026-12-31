import './App.css'
import { useState, useEffect, useRef, lazy, Suspense } from 'react'
import { MainLayout } from './components/layout'
import { FeedbackProvider, ErrorBoundary } from './components/common'
import { NxBrandLogo } from './components/common/NxBrandLogo'
import { ValueVisibilityProvider } from './context/ValueVisibilityContext'
import { MonthProvider } from './context/MonthContext'
import { TransactionUndoProvider } from './context/TransactionUndoContext.jsx'
import DueDateAlertsRuntime from './components/settings/DueDateAlertsRuntime'
import { useSession } from './context/sessionState.js'
import PageContent from './pages/PageContent'
import { apiClient } from './services/api/apiClient.js'

// Rotas públicas e de onboarding sob demanda: quem entra direto no painel
// não baixa landing/login/migração (e vice-versa).
const LoginPage = lazy(() => import('./pages/auth/LoginPage'))
const LegacyMigrationWizard = lazy(() => import('./pages/auth/LegacyMigrationWizard'))
const LandingPage = lazy(() => import('./pages/public/LandingPage'))
const LegalPage = lazy(() => import('./pages/public/LegalPage'))

// Rotas públicas (não exigem autenticação)
// '/onboarding' é uma rota autenticada e opcional para importar dados antigos.
const PUBLIC_PATHS = ['/', '/entrar', '/planos', '/termos', '/privacidade', '/lgpd']

const LEGAL_PATHS = ['/termos', '/privacidade', '/lgpd']

function isPublicPath(pathname) {
  return PUBLIC_PATHS.includes(pathname)
}

function AppShell() {
  const [activePage, setActivePage] = useState('dashboard')

  return (
    <FeedbackProvider>
      <ValueVisibilityProvider>
        <DueDateAlertsRuntime />
        <MonthProvider>
          <TransactionUndoProvider>
            <MainLayout activePage={activePage} onNavigate={setActivePage}>
              <ErrorBoundary key={activePage}>
                <PageContent activePage={activePage} onNavigate={setActivePage} />
              </ErrorBoundary>
            </MainLayout>
          </TransactionUndoProvider>
        </MonthProvider>
      </ValueVisibilityProvider>
    </FeedbackProvider>
  )
}

export function App() {
  const { loading, authenticated } = useSession()

  // Hooks devem ser chamados incondicionalmente, antes de qualquer retorno antecipado.
  const [pathname, setPathname] = useState(window.location.pathname)
  const checkoutStarted = useRef(false)

  useEffect(() => {
    const onPopState = () => setPathname(window.location.pathname)
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  useEffect(() => {
    if (loading || !authenticated || pathname !== '/app' || checkoutStarted.current) return
    const params = new URLSearchParams(window.location.search)
    const plan = params.get('checkoutPlan')
    if (!plan) return
    if (!['basico', 'profissional', 'vitalicio'].includes(plan)) {
      window.location.replace('/app')
      return
    }

    checkoutStarted.current = true
    apiClient.post('/billing/subscription', { plan, provider: 'stripe' })
      .then(({ checkoutUrl }) => {
        if (!checkoutUrl) throw new Error('O Stripe não retornou o endereço do checkout.')
        window.location.assign(checkoutUrl)
      })
      .catch(() => window.location.replace('/planos?checkout=unavailable'))
  }, [loading, authenticated, pathname])

  // Roteamento público vs autenticado
  if (isPublicPath(pathname)) {
    if (pathname === '/entrar') {
      return (
        <Suspense fallback={<div className="landing-loading" role="status" aria-live="polite"><NxBrandLogo size={48} /><div className="landing-loading-track"><span /></div><p>Carregando NX FINANCE</p></div>}>
          <LoginPage />
        </Suspense>
      )
    }
    if (LEGAL_PATHS.includes(pathname)) {
      const type = pathname.slice(1) // 'termos' | 'privacidade' | 'lgpd'
      return (
        <Suspense fallback={<div className="landing-loading" role="status" aria-live="polite"><NxBrandLogo size={48} /><div className="landing-loading-track"><span /></div><p>Carregando NX FINANCE</p></div>}>
          <LegalPage type={type} />
        </Suspense>
      )
    }
    // Landing pública (/ e /planos)
    return (
      <Suspense fallback={<div className="landing-loading" role="status" aria-live="polite"><NxBrandLogo size={48} /><div className="landing-loading-track"><span /></div><p>Carregando NX FINANCE</p></div>}>
        <LandingPage />
      </Suspense>
    )
  }

  // Rotas privadas aguardam a consulta de sessão antes de decidir o acesso.
  if (loading) return null

  // Qualquer outra rota exige autenticação
  if (!authenticated) {
    return (
        <Suspense fallback={<div className="landing-loading" role="status" aria-live="polite"><NxBrandLogo size={48} /><div className="landing-loading-track"><span /></div><p>Carregando NX FINANCE</p></div>}>
        <LoginPage />
      </Suspense>
    )
  }

  // A migração é opcional e só abre quando o usuário acessa /onboarding.
  if (pathname === '/onboarding') {
    if (new URLSearchParams(window.location.search).get('migrate') !== '1') {
      window.location.replace('/app')
      return null
    }

    return (
      <Suspense fallback={<div className="landing-loading" role="status" aria-live="polite"><NxBrandLogo size={48} /><div className="landing-loading-track"><span /></div><p>Carregando migração…</p></div>}>
        <LegacyMigrationWizard onComplete={() => {
          try { localStorage.setItem('nx_legacy_migration_done', '1') } catch { /* ignora */ }
          window.location.href = '/app'
        }} />
      </Suspense>
    )
  }

  // Autenticado: mostra o app.
  return <AppShell />
}

export default App
