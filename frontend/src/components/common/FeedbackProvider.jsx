import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState
} from 'react'
import { AlertTriangle, Info, X } from 'lucide-react'
import { SuccessIcon } from './AnimatedStateIcons'
import { ConfirmDialog } from './Modal'
import { FeedbackContext } from './feedbackContext'

const TOAST_ICONS = {
  success: SuccessIcon,
  error: AlertTriangle,
  warning: AlertTriangle,
  info: Info
}

function Toast({ toast, onDismiss }) {
  const Icon = TOAST_ICONS[toast.tone] || Info

  useEffect(() => {
    if (!toast.duration) return undefined
    const timer = window.setTimeout(() => onDismiss(toast.id), toast.duration)
    return () => window.clearTimeout(timer)
  }, [toast.id, toast.duration, onDismiss])

  return (
    <div
      className={`toast toast-${toast.tone}`}
      role={toast.tone === 'error' ? 'alert' : 'status'}
    >
      <Icon className="toast-icon" size={18} strokeWidth={2} aria-hidden="true" />
      <p className="toast-message">{toast.message}</p>
      {toast.actionLabel && (
        <button
          type="button"
          className="toast-action"
          onClick={() => {
            toast.onAction?.()
            onDismiss(toast.id)
          }}
        >
          {toast.actionLabel}
        </button>
      )}
      <button
        type="button"
        className="toast-close"
        onClick={() => onDismiss(toast.id)}
        aria-label="Fechar notificação"
      >
        <X size={14} strokeWidth={2} aria-hidden="true" />
      </button>
    </div>
  )
}

export function FeedbackProvider({ children }) {
  const [dialog, setDialog] = useState(null)
  const [toasts, setToasts] = useState([])
  const resolverRef = useRef(null)

  const confirm = useCallback((options) => {
    resolverRef.current?.(false)
    return new Promise((resolve) => {
      resolverRef.current = resolve
      setDialog(options)
    })
  }, [])

  const closeDialog = useCallback((result) => {
    const resolve = resolverRef.current
    resolverRef.current = null
    setDialog(null)
    resolve?.(result)
  }, [])

  const notify = useCallback((message, options = {}) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`
    setToasts((current) => [
      ...current,
      {
        id,
        message,
        tone: options.tone || 'success',
        duration: options.duration ?? 4000,
        actionLabel: options.actionLabel || null,
        onAction: options.onAction
      }
    ])
  }, [])

  const dismissToast = useCallback((id) => {
    setToasts((current) => current.filter((toast) => toast.id !== id))
  }, [])

  const value = useMemo(() => ({ confirm, notify }), [confirm, notify])

  return (
    <FeedbackContext.Provider value={value}>
      {children}

      <ConfirmDialog
        isOpen={Boolean(dialog)}
        title={dialog?.title || 'Confirmar ação'}
        message={dialog?.message || ''}
        warning={dialog?.warning}
        confirmText={dialog?.confirmText}
        cancelText={dialog?.cancelText}
        variant={dialog?.variant}
        showCancel={dialog?.showCancel !== false}
        onConfirm={() => closeDialog(true)}
        onClose={() => closeDialog(false)}
      />

      <div className="toast-viewport" aria-live="polite" aria-atomic="false">
        {toasts.map((toast) => (
          <Toast key={toast.id} toast={toast} onDismiss={dismissToast} />
        ))}
      </div>
    </FeedbackContext.Provider>
  )
}
