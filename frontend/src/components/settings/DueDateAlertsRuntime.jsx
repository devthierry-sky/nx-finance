import { useEffect } from 'react'
import { apiClient } from '../../services/api/apiClient'
import { dataService } from '../../services/dataService'
import { buildDueDateAlerts, getAlertReferenceDate, isBrowserNotificationSupported } from '../../services/browserAlerts'

function shiftMonth(month, amount) {
  const [year, monthNumber] = month.split('-').map(Number)
  const index = year * 12 + monthNumber - 1 + amount
  return `${Math.floor(index / 12)}-${String(index % 12 + 1).padStart(2, '0')}`
}

export default function DueDateAlertsRuntime() {
  useEffect(() => {
    if (!isBrowserNotificationSupported()) return undefined

    let cancelled = false
    const check = async () => {
      if (cancelled || globalThis.Notification.permission !== 'granted') return
      const today = getAlertReferenceDate()
      const month = today.slice(0, 7)
      try {
        const [bills, invoices] = await Promise.all([
          dataService.recurringBills.getUpcoming(1, new Date(`${today}T12:00:00`)),
          apiClient.get(`/credit-cards/invoices?from=${shiftMonth(month, -1)}&to=${shiftMonth(month, 1)}`)
        ])
        if (cancelled) return
        const candidates = [
          ...(bills || [])
            .filter(bill => !bill.creditCardId && bill.status !== 'paid')
            .map(bill => ({
              id: `bill:${bill.id || bill.billId}:${bill.dueDate}`,
              name: bill.description || bill.name || 'Conta recorrente',
              dueDate: bill.dueDate,
              amount: bill.amount,
              paid: bill.status === 'paid'
            })),
          ...(Array.isArray(invoices) ? invoices : [])
            .filter(invoice => invoice.status !== 'paid')
            .map(invoice => ({
              id: `invoice:${invoice.creditCardId}:${invoice.periodEnd}`,
              name: `Fatura ${invoice.cardName}`,
              dueDate: invoice.dueDate,
              amount: invoice.total,
              paid: false
            }))
        ]
        const alerts = buildDueDateAlerts(candidates, { referenceDate: today, withinDays: 1 })
        let notified = {}
        try { notified = JSON.parse(localStorage.getItem('nx_due_date_alerts') || '{}') || {} } catch { notified = {} }
        const fresh = Object.fromEntries(Object.entries(notified).filter(([, date]) => date >= shiftMonth(today.slice(0, 7), -1)))
        for (const alert of alerts) {
          const key = `${alert.id}:${today}`
          if (fresh[key]) continue
          const notification = new globalThis.Notification(alert.title, { body: alert.body, tag: key })
          notification.onclick = () => { window.focus(); notification.close() }
          fresh[key] = today
        }
        localStorage.setItem('nx_due_date_alerts', JSON.stringify(fresh))
      } catch {
        // Falha temporária de rede não deve interromper a interface.
      }
    }

    void check()
    const interval = window.setInterval(() => { void check() }, 30 * 60 * 1000)
    const onVisible = () => { if (document.visibilityState === 'visible') void check() }
    const onPermissionChange = () => { void check() }
    window.addEventListener('focus', onVisible)
    window.addEventListener('nx-finance:alerts-permission-updated', onPermissionChange)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      cancelled = true
      window.clearInterval(interval)
      window.removeEventListener('focus', onVisible)
      window.removeEventListener('nx-finance:alerts-permission-updated', onPermissionChange)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])

  return null
}
