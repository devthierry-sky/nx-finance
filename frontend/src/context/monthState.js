import { createContext, useContext } from 'react'

export const MonthContext = createContext(null)

export function useMonth() {
  const context = useContext(MonthContext)
  if (!context) throw new Error('useMonth deve ser usado dentro de MonthProvider')
  return context
}
