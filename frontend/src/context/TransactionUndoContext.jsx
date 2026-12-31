import { useCallback, useEffect, useState } from 'react'
import { createUndoController } from '../services/undoQueue'
import { dataService } from '../services/dataService'
import { useFeedback } from '../components/common/feedbackContext'
import { TransactionUndoContext } from './transactionUndoContext'

export function TransactionUndoProvider({ children }) {
  const { notify } = useFeedback()
  const [controller] = useState(() => createUndoController({ delayMs: 7000 }))

  useEffect(() => () => controller.flushAll(), [controller])

  const scheduleUndo = useCallback((transactions, message = 'Movimentação salva.') => {
    const entries = (Array.isArray(transactions) ? transactions : [transactions])
      .filter(transaction => transaction?.id)
    if (!entries.length) {
      notify(message)
      return
    }

    const id = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`
    controller.schedule(id, {
      onCommit: () => {},
      onUndo: () => {
        void (async () => {
          try {
            for (const transaction of entries) await dataService.transactions.delete(transaction.id)
            window.dispatchEvent(new CustomEvent('nx-finance:transactions-updated'))
            notify(entries.length > 1 ? 'Parcelamento desfeito.' : 'Movimentação desfeita.', { tone: 'info' })
          } catch (error) {
            notify(error?.message || 'Não foi possível desfazer a movimentação.', { tone: 'error' })
          }
        })()
      }
    })

    notify(message, {
      duration: 7000,
      actionLabel: 'Desfazer',
      onAction: () => controller.undo(id)
    })
  }, [controller, notify])

  return (
    <TransactionUndoContext.Provider value={scheduleUndo}>
      {children}
    </TransactionUndoContext.Provider>
  )
}
