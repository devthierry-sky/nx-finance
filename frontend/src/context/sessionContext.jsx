import { createContext, useContext, useEffect, useState } from 'react'
import { apiClient, UNAUTHORIZED_EVENT } from '../services/api/apiClient.js'

const SessionContext = createContext(null)

export function useSession() {
  const context = useContext(SessionContext)
  if (!context) throw new Error('useSession deve ser usado dentro de SessionProvider')
  return context
}

export function SessionProvider({ children, onLogin, onLogout }) {
  const [session, setSession] = useState(null) // null = carregando, { authenticated, user } ou false
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let mounted = true

    async function loadSession() {
      try {
        const data = await apiClient.get('/auth/session')
        if (mounted) setSession(data)
      } catch (error) {
        if (mounted) setSession({ authenticated: false, user: null })
      } finally {
        if (mounted) setLoading(false)
      }
    }

    loadSession()

    const handleUnauthorized = (event) => {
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
    // Redireciona para o provedor OIDC via backend
    window.location.href = `${(import.meta.env?.VITE_API_URL || 'http://localhost:3001/api').replace(/\/+$/, '')}/auth/login`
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

export default SessionContext
