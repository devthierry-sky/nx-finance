import './App.css'
import { useState, useEffect } from 'react'
import { MainLayout } from './components/layout'
import { FeedbackProvider, ErrorBoundary } from './components/common'
import { ValueVisibilityProvider } from './context/ValueVisibilityContext'
import { MonthProvider } from './context/MonthContext'
import { useSession } from './context/sessionContext'
import PageContent from './pages/PageContent'
import { LoginPage, LegacyMigrationWizard } from './pages/auth'
import { LandingPage, LegalPage } from './pages/public'

// Rotas públicas (não exigem autenticação)
const PUBLIC_PATHS = ['/', '/entrar', '/planos', '/termos', '/privacidade', '/lgpd', '/onboarding']

const LEGAL_PATHS = ['/termos', '/privacidade', '/lgpd']

const LEGACY_KEYS = [
  'monevo_categories',
  'monevo_investments',
  'monevo_recurring_bills',
  'monevo_transactions',
  'monevo_budgets',
  'monevo_goals',
  'monevo_settings',
  'monevo_hide_values'
]

function isPublicPath(pathname) {
  return PUBLIC_PATHS.includes(pathname)
}

function AppShell() {
  const [activePage, setActivePage] = useState('dashboard')

  return (
    <FeedbackProvider>
      <ValueVisibilityProvider>
        <MonthProvider>
          <MainLayout activePage={activePage} onNavigate={setActivePage}>
            <ErrorBoundary key={activePage}>
              <PageContent activePage={activePage} onNavigate={setActivePage} />
            </ErrorBoundary>
          </MainLayout>
        </MonthProvider>
      </ValueVisibilityProvider>
    </FeedbackProvider>
  )
}

export function App() {
  const { session, loading, authenticated, login, logout } = useSession()

  // Enquanto carrega a sessão, não renderiza nada (evita flicker).
  if (loading) return null

  const [pathname, setPathname] = useState(window.location.pathname)

  useEffect(() => {
    const onPopState = () => setPathname(window.location.pathname)
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  // Roteamento público vs autenticado
  if (isPublicPath(pathname)) {
    if (pathname === '/entrar') {
      return <LoginPage />
    }
    if (LEGAL_PATHS.includes(pathname)) {
      const type = pathname.slice(1) // 'termos' | 'privacidade' | 'lgpd'
      return <LegalPage type={type} />
    }
    // Landing pública (/ e /planos)
    return <LandingPage />
  }

  // Qualquer outra rota exige autenticação
  if (!authenticated) {
    // Redireciona para login preservando a rota pretendida
    const returnTo = pathname === '/' ? '/' : pathname
    window.location.href = `/entrar?returnTo=${encodeURIComponent(returnTo)}`
    return null
  }

  // Se há dados legados no localStorage e ainda não fez onboarding, redireciona
  const hasLegacy = (() => {
    try {
      return LEGACY_KEYS.some((k) => Boolean(localStorage.getItem(k)))
    } catch { return false }
  })()

  if (hasLegacy && pathname !== '/onboarding') {
    window.location.href = '/onboarding'
    return null
  }

  // Rota de onboarding de migração (apenas autenticado)
  if (pathname === '/onboarding') {
    return <LegacyMigrationWizard onComplete={() => {
      window.location.href = '/app'
    }} />
  }

  // Autenticado: mostra o app.
  return <AppShell />
}

export default App
