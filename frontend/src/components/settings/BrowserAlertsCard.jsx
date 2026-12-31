import { useEffect, useState } from 'react'
import { Bell } from 'lucide-react'
import {
  isBrowserNotificationSupported,
  requestAlertPermission
} from '../../services/browserAlerts'

function BrowserAlertsCard() {
  const supported = isBrowserNotificationSupported()
  const [permission, setPermission] = useState(() => (
    supported ? globalThis.Notification.permission : 'unsupported'
  ))

  const handleEnable = async () => {
    const result = await requestAlertPermission()
    setPermission(result)
    if (result === 'granted') window.dispatchEvent(new Event('nx-finance:alerts-permission-updated'))
  }

  useEffect(() => {
    if (!supported) return undefined
    const sync = () => setPermission(globalThis.Notification.permission)
    window.addEventListener('nx-finance:alerts-permission-updated', sync)
    return () => window.removeEventListener('nx-finance:alerts-permission-updated', sync)
  }, [supported])

  return (
    <section className="section" aria-label="Alertas de vencimento no navegador">
      <div className="card" style={{ padding: '20px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginBottom: '8px' }}>
          <span style={{ fontWeight: 600, fontSize: '0.95rem' }}>Alertas de vencimento no navegador</span>
          <Bell size={18} aria-hidden="true" style={{ opacity: 0.75, flexShrink: 0 }} />
        </div>
        <p className="form-hint" style={{ marginTop: '0.5rem' }}>
          O app verifica vencimentos ao abrir, ao voltar para esta aba e a cada 30 minutos enquanto estiver aberto. O navegador precisa continuar aberto para enviar os avisos.
        </p>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginTop: '0.75rem', flexWrap: 'wrap' }}>
          {permission === 'granted' ? (
            <span style={{ fontSize: '0.875rem', color: 'var(--color-success)' }}>
              Alertas ativados neste navegador
            </span>
          ) : permission === 'denied' ? (
            <span style={{ fontSize: '0.875rem', color: 'var(--color-danger)' }}>
              Permissão bloqueada nas configurações do navegador
            </span>
          ) : permission === 'unsupported' ? (
            <span style={{ fontSize: '0.875rem', opacity: 0.75 }}>
              Este navegador não suporta notificações locais
            </span>
          ) : (
            <button type="button" className="btn btn-primary" onClick={handleEnable}>
              Ativar alertas no navegador
            </button>
          )}
        </div>
      </div>
    </section>
  )
}

export default BrowserAlertsCard
