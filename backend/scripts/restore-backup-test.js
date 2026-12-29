import 'dotenv/config'
import { mkdir, readFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { gunzipSync } from 'node:zlib'
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '../generated/prisma/client.ts'
import { decryptBackupPayload } from '../src/services/backupSchedulerService.js'
import { importSnapshot, validateImportPayload } from '../src/services/maintenanceService.js'
import { restoreAttachmentsFromBackup } from '../src/services/transactionAttachmentService.js'

export function validateRestoreTarget(targetUrl, activeUrl) {
  if (typeof targetUrl !== 'string' || !targetUrl) throw new Error('RESTORE_TEST_DATABASE_URL is required.')
  if (targetUrl === activeUrl) throw new Error('Restore target must not be the active DATABASE_URL.')
  let parsed
  try { parsed = new URL(targetUrl) } catch { throw new Error('RESTORE_TEST_DATABASE_URL is invalid.') }
  const databaseName = decodeURIComponent(parsed.pathname.replace(/^\//, ''))
  if (!/_test$/i.test(databaseName)) throw new Error('Restore target database name must end with _test.')
  if (activeUrl) {
    try {
      const active = new URL(activeUrl)
      const sameDatabase = active.hostname === parsed.hostname && active.port === parsed.port && active.pathname === parsed.pathname
      if (sameDatabase) throw new Error('Restore target must not be the active DATABASE_URL.')
    } catch (error) {
      if (error.message === 'Restore target must not be the active DATABASE_URL.') throw error
    }
  }
  return databaseName
}

async function main() {
  const [backupPath, confirmation] = process.argv.slice(2)
  if (!backupPath || confirmation !== '--confirm-restore' || process.argv.length !== 4) {
    throw new Error('Usage: npm run backup:restore-test -- <backup.json.enc> --confirm-restore')
  }
  if (!backupPath.endsWith('.json.enc')) throw new Error('Input must be an encrypted .json.enc backup.')
  const targetUrl = process.env.RESTORE_TEST_DATABASE_URL
  const userId = process.env.RESTORE_TEST_USER_ID
  validateRestoreTarget(targetUrl, process.env.DATABASE_URL)
  if (!userId) throw new Error('RESTORE_TEST_USER_ID must identify an existing user in the test database.')

  const plaintext = decryptBackupPayload(await readFile(backupPath))
  const snapshot = JSON.parse(plaintext)
  const dateKey = /monevo-backup-(\d{4}-\d{2}-\d{2})\.json\.enc$/.exec(backupPath)?.[1]
  const attachmentPath = dateKey ? join(dirname(backupPath), `monevo-attachments-${dateKey}.json.gz.enc`) : null
  let attachmentItems = []
  if (attachmentPath) {
    try {
      const packed = decryptBackupPayload(await readFile(attachmentPath))
      attachmentItems = JSON.parse(gunzipSync(Buffer.from(packed, 'base64')).toString('utf8')).attachments
    } catch (error) {
      if (error?.code !== 'ENOENT') throw new Error(`Encrypted attachment backup is invalid: ${error.message}`)
    }
  }
  const expectedAttachments = Array.isArray(snapshot.transactionAttachments) ? snapshot.transactionAttachments.length : 0
  if (expectedAttachments !== attachmentItems.length) {
    throw new Error('Database snapshot and encrypted attachment archive are incomplete or do not match.')
  }
  const payload = validateImportPayload({ mode: 'replace', confirmation: 'SUBSTITUIR', data: snapshot })
  const client = new PrismaClient({ adapter: new PrismaPg({ connectionString: targetUrl }) })
  try {
    const testUser = await client.user.findUnique({ where: { id: userId }, select: { id: true } })
    if (!testUser) throw new Error('RESTORE_TEST_USER_ID was not found in the test database.')
    const report = await client.$transaction(
      tx => importSnapshot(payload, { actor: { userId, mode: 'session', sessionId: null }, client: tx }),
      { timeout: 60_000, maxWait: 10_000 }
    )
    const storageRoot = resolve(process.env.RESTORE_TEST_RECEIPT_STORAGE_DIR || 'restore-test-uploads')
    await mkdir(storageRoot, { recursive: true })
    const attachmentsRestored = attachmentItems.length
      ? await restoreAttachmentsFromBackup(userId, attachmentItems, { db: client, storageRoot })
      : 0
    const imported = Object.fromEntries(Object.entries(report)
      .filter(([, value]) => value && typeof value.created === 'number')
      .map(([name, value]) => [name, value.created]))
    console.log(JSON.stringify({ mode: report.mode, cleared: report.cleared, imported, attachmentsRestored, storageRoot, warnings: report.warnings.length }, null, 2))
  } finally {
    await client.$disconnect()
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => {
    console.error(`Backup restore test failed: ${error.message}`)
    process.exitCode = 1
  })
}
