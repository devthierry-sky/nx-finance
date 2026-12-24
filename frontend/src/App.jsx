import './App.css'
import { useState } from 'react'
import { MainLayout } from './components/layout'
import { FeedbackProvider, ErrorBoundary } from './components/common'
import { ValueVisibilityProvider } from './context/ValueVisibilityContext'
import { MonthProvider } from './context/MonthContext'
import { useSession } from './context/sessionContext'
import PageContent from './pages/PageContent'
import { LoginPage } from './pages/auth'

export function App() {
  const { session, loading, authenticated } = useSession()
  const [activePage, setActivePage] = useState('dashboard')

  // Enquanto carrega a sessão, não renderiza nada (evita flicker).
  if (loading) return null

  // Não autenticado: mostra a página de login.
  if (!authenticated) {
    return <LoginPage />
  }

  // Autenticado: mostra o app.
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

export default App
