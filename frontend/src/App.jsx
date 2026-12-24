import './App.css'
import { useState, useEffect } from 'react'
import { MainLayout } from './components/layout'
import { FeedbackProvider, ErrorBoundary } from './components/common'
import { ValueVisibilityProvider } from './context/ValueVisibilityContext'
import { MonthProvider } from './context/MonthContext'
import { useSession } from './context/sessionContext'
import PageContent from './pages/PageContent'
import { LoginPage } from './pages/auth'
import { LandingPage } from './pages/public'

// Rotas públicas (não exigem autenticação)
const PUBLIC_PATHS = ['/', '/entrar', '/planos', '/termos', '/privacidade', '/lgpd']

function isPublicPath(pathname) {
  return PUBLIC_PATHS.includes(pathname) || pathname.startsWith('/planos') || pathname.startsWith('/termos') || pathname.startsWith('/privacidade') || pathname.startsWith('/lgpd')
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
    // Landing pública (inclui /planos, /termos, /privacidade, /lgpd)
    return <LandingPage />
  }

  // Qualquer outra rota exige autenticação
  if (!authenticated) {
    // Redireciona para login preservando a rota pretendida
    const returnTo = pathname === '/' ? '/' : pathname
    window.location.href = `/entrar?returnTo=${encodeURIComponent(returnTo)}`
    return null
  }

  // Autenticado: mostra o app.
  return <AppShell />
}

export default App
