import { useEffect, useState } from 'react'
import { apiClient, UNAUTHORIZED_EVENT } from '../services/api/apiClient.js'
import { SessionContext } from './sessionState.js'

export function SessionProvider({ children, onLogin, onLogout }) {
  const [session, setSession] = useState(null) // null = carregando, { authenticated, user } ou false
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let mounted = true

    async function loadSession() {
      try {
        const data = await apiClient.get('/auth/session')
        if (mounted) {
          setSession(typeof data === 'object' && data !== null ? data : { authenticated: false, user: null })
        }
      } catch {
        if (mounted) setSession({ authenticated: false, user: null })
      } finally {
        if (mounted) setLoading(false)
      }
    }

    loadSession()

    const handleUnauthorized = () => {
      if (!mounted) return
      setSession({ authenticated: false, user: null })
      if (onLogout) onLogout()
    }

    globalThis.addEventListener(UNAUTHORIZED_EVENT, handleUnauthorized)
    return () => {
      mounted = false
      globalThis.removeEventListener(UNAUTHORIZED_EVENT, handleUnauthorized)
    }
  }, [onLogin, onLogout])

  const login = async () => {
    // Redireciona para o provedor OIDC via backend, preservando o destino
    // pretendido (padrão: painel do app).
    const requested = new URLSearchParams(window.location.search).get('returnTo')
    const returnTo =
      requested && !requested.startsWith('/onboarding') && requested.startsWith('/') && !requested.startsWith('//') && !requested.includes('\\')
        ? requested
        : '/app'
    const defaultBase =
      typeof window !== 'undefined' && window.location?.hostname === '127.0.0.1'
        ? 'http://127.0.0.1:3001/api'
        : 'http://localhost:3001/api'
    const base = (import.meta.env?.VITE_API_URL || defaultBase).replace(/\/+$/, '')
    window.location.href = `${base}/auth/login?returnTo=${encodeURIComponent(returnTo)}`
  }

  const logout = async () => {
    try {
      await apiClient.post('/auth/logout')
    } catch {
      // Ignora erro de rede no logout; limpa sessão local de qualquer forma
    }
    setSession({ authenticated: false, user: null })
    if (onLogout) onLogout()
  }

  const value = {
    session,
    loading,
    authenticated: Boolean(session?.authenticated),
    user: session?.user ?? null,
    login,
    logout
  }

  return (
    <SessionContext.Provider value={value}>
      {children}
    </SessionContext.Provider>
  )
}

