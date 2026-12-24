import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { ErrorBoundary } from './components/common'
import { SessionProvider } from './context/sessionContext'
import { applyUiPreferences } from './services/preferences'

applyUiPreferences()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <SessionProvider>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </SessionProvider>
  </StrictMode>,
)

// PWA: registra apenas em produção para não interferir no HMR.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js')
      .catch(error => console.error('Falha ao registrar service worker:', error))
  })
}
