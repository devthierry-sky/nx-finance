import { useEffect, useState } from 'react'
import { readSessionState, writeSessionState } from '../services/uiState'

/**
 * useState persistido no sessionStorage, para manter filtros e período ao
 * navegar entre páginas. Não use para dados financeiros.
 */
export function usePersistentState(key, initialValue) {
  const [value, setValue] = useState(() => readSessionState(key, initialValue))

  useEffect(() => {
    writeSessionState(key, value)
  }, [key, value])

  return [value, setValue]
}
