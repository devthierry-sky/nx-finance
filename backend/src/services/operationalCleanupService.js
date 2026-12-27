import { logger } from '../lib/logger.js'
import { prisma } from '../lib/prisma.js'

const DAY_MS = 24 * 60 * 60 * 1000
const WEBHOOK_RETENTION_DAYS = 180
const CLEANUP_INTERVAL_MS = DAY_MS

let timer = null
let inFlight = null

export async function cleanupOperationalRecords({ db = prisma, now = new Date() } = {}) {
  const processedBefore = new Date(now.getTime() - WEBHOOK_RETENTION_DAYS * DAY_MS)
  const [rateLimitBuckets, billingWebhookEvents] = await Promise.all([
    db.rateLimitBucket.deleteMany({ where: { resetAt: { lt: now } } }),
    db.billingWebhookEvent.deleteMany({
      where: { status: 'processed', processedAt: { lt: processedBefore } }
    })
  ])
  return { rateLimitBuckets: rateLimitBuckets.count, billingWebhookEvents: billingWebhookEvents.count }
}

export function startOperationalCleanup() {
  if (timer) return false
  const run = () => {
    if (inFlight) return inFlight
    inFlight = cleanupOperationalRecords()
      .then(result => {
        if (result.rateLimitBuckets || result.billingWebhookEvents) {
          logger.info(result, 'Pruned expired operational records')
        }
        return result
      })
      .catch(error => {
        logger.error({ err: error }, 'Operational record cleanup failed')
      })
      .finally(() => { inFlight = null })
    return inFlight
  }
  void run()
  timer = setInterval(() => { void run() }, CLEANUP_INTERVAL_MS)
  timer.unref?.()
  return true
}

export function stopOperationalCleanup() {
  if (timer) clearInterval(timer)
  timer = null
}
