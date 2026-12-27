import 'dotenv/config'
import app from './app.js'
import { startAutomaticQuoteRefresh, stopAutomaticQuoteRefresh } from './services/marketData/marketDataService.js'
import { encryptLegacyAutomaticBackups, startAutomaticBackup, stopAutomaticBackup } from './services/backupSchedulerService.js'
import { assertAuthConfig } from './middleware/auth.js'
import { parseEnv } from './lib/env.js'
import { logger } from './lib/logger.js'
import { prisma } from './lib/prisma.js'
import { assertTotpEncryptionConfig } from './services/totpService.js'
import { startOperationalCleanup, stopOperationalCleanup } from './services/operationalCleanupService.js'
import { processAutomaticRecurringBills } from './services/recurringBillService.js'

const env = parseEnv()
assertAuthConfig(env)
await assertTotpEncryptionConfig({ db: prisma, env })
if (env.BACKUP_ENCRYPTION_KEY) {
  const convertedBackups = await encryptLegacyAutomaticBackups()
  if (convertedBackups) logger.info({ convertedBackups }, 'Migrated legacy backups to encrypted files')
}

const PORT = env.PORT
// Por padrão a API fica acessível apenas no próprio computador.
// Use HOST=0.0.0.0 somente se precisar expor na rede (e leia os riscos no README).
const HOST = env.HOST || (env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1')

const server = app.listen(PORT, HOST, () => {
  logger.info(`NX FINANCE API running at http://${HOST}:${PORT}`)

  const automatic = startAutomaticQuoteRefresh()
  if (automatic.started) {
    logger.info(`Atualização automática de cotações a cada ${Math.round(automatic.intervalMs / 60000)} min`)
  } else {
    logger.info(`Atualização automática de cotações desativada: ${automatic.reason}`)
  }

  const backup = startAutomaticBackup()
  if (backup.started) {
    logger.info(`Backup automático (${backup.scope === 'all-users' ? 'todos os usuários' : 'por usuário'}) a cada ${Math.round(backup.intervalMs / 3600000)} h`)
  } else {
    logger.info(`Backup automático desativado: ${backup.reason}`)
  }
  startOperationalCleanup()
})

let shuttingDown = false
const recurringTimer = setInterval(() => {
  processAutomaticRecurringBills().catch(error => logger.error({ err: error }, 'Automatic recurring bill check failed'))
}, 15 * 60 * 1000)
recurringTimer.unref?.()
processAutomaticRecurringBills().catch(error => logger.error({ err: error }, 'Initial recurring bill check failed'))

async function shutdown(signal) {
  if (shuttingDown) return
  shuttingDown = true
  logger.info({ signal }, 'Encerrando servidor...')

  stopAutomaticQuoteRefresh()
  stopAutomaticBackup()
  stopOperationalCleanup()
  clearInterval(recurringTimer)

  const forceExit = setTimeout(() => process.exit(1), 10000)
  forceExit.unref?.()

  server.close(async () => {
    clearTimeout(forceExit)
    await prisma.$disconnect().catch(() => {})
    process.exit(0)
  })
}

process.on('SIGTERM', () => shutdown('SIGTERM'))
process.on('SIGINT', () => shutdown('SIGINT'))
