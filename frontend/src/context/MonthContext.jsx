import { createContext, useCallback, useContext, useEffect, useMemo } from 'react'
import { usePersistentState } from '../hooks/usePersistentState'
import { getCurrentMonthYear } from '../utils/formatters'

const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/
const MonthContext = createContext(null)

/**
 * Mês de referência compartilhado entre Dashboard, Movimentações e Orçamentos.
 * É estado de interface (sessionStorage), nunca persistência financeira.
 */
export function MonthProvider({ children }) {
  const [storedMonth, setStoredMonth] = usePersistentState('global:month', getCurrentMonthYear())
  const month = MONTH_PATTERN.test(storedMonth) ? storedMonth : getCurrentMonthYear()

  // Repara valores inválidos que possam ter ficado no sessionStorage.
  useEffect(() => {
    if (storedMonth !== month) setStoredMonth(month)
  }, [storedMonth, month, setStoredMonth])

  const setMonth = useCallback((value) => {
    if (MONTH_PATTERN.test(value)) setStoredMonth(value)
  }, [setStoredMonth])

  const value = useMemo(() => ({ month, setMonth }), [month, setMonth])

  return <MonthContext.Provider value={value}>{children}</MonthContext.Provider>
}

export function useMonth() {
  const context = useContext(MonthContext)
  if (!context) throw new Error('useMonth deve ser usado dentro de MonthProvider')
  return context
}
