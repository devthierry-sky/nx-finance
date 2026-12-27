import { useState, useEffect, useCallback, useMemo } from 'react'
import { ValueVisibilityContext } from './valueVisibility'

const STORAGE_KEY = 'monevo_hide_values'

export function ValueVisibilityProvider({ children }) {
  const [hideValues, setHideValues] = useState(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY)
      return stored === 'true'
    } catch {
      return false
    }
  })

  // Persist preference to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, String(hideValues))
    } catch {
      // Ignore storage errors
    }
  }, [hideValues])

  const toggleHideValues = useCallback(() => {
    setHideValues(prev => !prev)
  }, [])

  const value = useMemo(() => ({
    hideValues,
    toggleHideValues,
    setHideValues
  }), [hideValues, toggleHideValues])

  return (
    <ValueVisibilityContext.Provider value={value}>
      {children}
    </ValueVisibilityContext.Provider>
  )
}
