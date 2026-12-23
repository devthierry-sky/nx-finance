import './App.css'
import { useState } from 'react'
import { MainLayout } from './components/layout'
import { FeedbackProvider, ErrorBoundary } from './components/common'
import { ValueVisibilityProvider } from './context/ValueVisibilityContext'
import { MonthProvider } from './context/MonthContext'
import PageContent from './pages/PageContent'

function App() {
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

export default App
