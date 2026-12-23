import { mkdir, readdir, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { exportSnapshot } from './maintenanceService.js'

const DEFAULT_DIRECTORY = fileURLToPath(new URL('../../backups', import.meta.url))
const DAY_MS = 24 * 60 * 60 * 1000

let timer = null
let initialTimer = null
let running = null

const status = {
  running: false,
  lastRunAt: null,
  lastSuccessAt: null,
  lastError: null,
  lastFile: null,
  intervalMs: null
}

export function getAutomaticBackupStatus() {
  return { ...status }
}

/**
 * Grava um snapshot completo em JSON no diretório informado.
 * Nome diário (sobrescreve o do dia) e retenção por dias.
 */
export async function writeDailyBackup({
  directory = process.env.BACKUP_DIR || DEFAULT_DIRECTORY,
  now = new Date(),
  retentionDays = Number(process.env.BACKUP_RETENTION_DAYS) || 30
} = {}) {
  await mkdir(directory, { recursive: true })

  const snapshot = await exportSnapshot()
  const dateKey = now.toISOString().slice(0, 10)
  const file = join(directory, `monevo-backup-${dateKey}.json`)

  await writeFile(
    file,
    JSON.stringify({ ...snapshot, kind: 'automatic', createdAt: now.toISOString() }, null, 2),
    'utf8'
  )

  const cutoff = new Date(now.getTime() - retentionDays * DAY_MS)
    .toISOString()
    .slice(0, 10)
  let pruned = 0

  for (const name of await readdir(directory)) {
    const match = /^monevo-backup-(\d{4}-\d{2}-\d{2})\.json$/.exec(name)
    if (match && match[1] < cutoff) {
      await unlink(join(directory, name))
      pruned += 1
    }
  }

  return { file, pruned }
}

export async function runAutomaticBackup(options = {}) {
  if (running) return { skipped: true, reason: 'Backup já em andamento.' }

  status.running = true
  status.lastRunAt = new Date().toISOString()
  status.lastError = null

  running = writeDailyBackup(options)
    .then(result => {
      status.lastSuccessAt = new Date().toISOString()
      status.lastFile = result.file
      return result
    })
    .catch(error => {
      status.lastError = error.message
      throw error
    })
    .finally(() => {
      status.running = false
      running = null
    })

  return running
}

export function startAutomaticBackup({
  intervalMs = Number(process.env.BACKUP_INTERVAL_MS) || DAY_MS
} = {}) {
  if (timer || initialTimer) {
    return { started: false, reason: 'Rotina de backup já iniciada.', intervalMs: status.intervalMs }
  }

  const tick = () => {
    runAutomaticBackup().catch(error => {
      console.error('Falha no backup automático:', error.message)
    })
  }

  // Primeiro backup 30s após o servidor subir; depois a cada intervalo.
  initialTimer = setTimeout(tick, 30000)
  initialTimer.unref?.()
  timer = setInterval(tick, intervalMs)
  timer.unref?.()
  status.intervalMs = intervalMs

  return { started: true, intervalMs }
}

export function stopAutomaticBackup() {
  if (initialTimer) clearTimeout(initialTimer)
  if (timer) clearInterval(timer)
  initialTimer = null
  timer = null
  status.intervalMs = null
}
