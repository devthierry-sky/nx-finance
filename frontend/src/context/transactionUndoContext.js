import { createContext, useContext } from 'react'

export const TransactionUndoContext = createContext(null)

export function useTransactionUndo() {
  const scheduleUndo = useContext(TransactionUndoContext)
  if (!scheduleUndo) throw new Error('useTransactionUndo precisa estar dentro de TransactionUndoProvider.')
  return scheduleUndo
}
