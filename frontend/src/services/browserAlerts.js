/**
 * Alertas de vencimento no proprio navegador (Web Notification API).
 */

export function isBrowserNotificationSupported() {
  return typeof globalThis !== 'undefined' && 'Notification' in globalThis
}

/**
 * Filtra contas e faturas que vencem ate `withinDays` dias (default: 1 = amanha).
 */
export function buildDueDateAlerts(bills = [], { referenceDate, withinDays = 1 } = {}) {
  const ref = referenceDate
    ? new Date(`${referenceDate}T00:00:00.000Z`)
    : new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00.000Z')
  const msPerDay = 86_400_000

  return bills
    .filter((bill) => bill?.dueDate && !bill.paid)
    .map((bill) => {
      const due = new Date(`${String(bill.dueDate).slice(0, 10)}T00:00:00.000Z`)
      const daysUntilDue = Math.round((due.getTime() - ref.getTime()) / msPerDay)
      return {
        id: bill.id || bill.name,
        title: daysUntilDue === 0
          ? `Vence hoje: ${bill.name}`
          : `Vence em ${daysUntilDue} dia(s): ${bill.name}`,
        body: `Valor: R$ ${(Number(bill.amount) || 0).toFixed(2).replace('.', ',')}`,
        daysUntilDue
      }
    })
    .filter((alert) => alert.daysUntilDue >= 0 && alert.daysUntilDue <= withinDays)
    .sort((a, b) => a.daysUntilDue - b.daysUntilDue)
}

export async function requestAlertPermission(notificationApi = globalThis.Notification) {
  if (!notificationApi || typeof notificationApi.requestPermission !== 'function') {
    return 'unsupported'
  }
  return notificationApi.requestPermission()
}

export function getAlertReferenceDate(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(now)
}
