import { mkdir, readdir, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { exportSnapshot } from './maintenanceService.js'
import { assertActor } from '../lib/scoping.js'
import { prisma } from '../lib/prisma.js'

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
 * Grava um snapshot de backup de um usuário específico em diretório separado
 * por userId (backups/<userId>/). Nome diário e retenção por dias.
 */
export async function writeDailyBackup({
  actor,
  directory,
  now = new Date(),
  retentionDays = Number(process.env.BACKUP_RETENTION_DAYS) || 30,
  client
} = {}) {
  const { userId } = assertActor(actor)
  const userDir = join(directory || DEFAULT_DIRECTORY, userId)

  await mkdir(userDir, { recursive: true })

  const snapshot = await exportSnapshot(actor, client)
  const dateKey = now.toISOString().slice(0, 10)
  const file = join(userDir, `monevo-backup-${dateKey}.json`)

  await writeFile(
    file,
    JSON.stringify({ ...snapshot, kind: 'automatic', createdAt: now.toISOString() }, null, 2),
    'utf8'
  )

  const cutoff = new Date(now.getTime() - retentionDays * DAY_MS)
    .toISOString()
    .slice(0, 10)
  let pruned = 0

  for (const name of await readdir(userDir)) {
    const match = /^monevo-backup-(\d{4}-\d{2}-\d{2})\.json$/.exec(name)
    if (match && match[1] < cutoff) {
      await unlink(join(userDir, name))
      pruned += 1
    }
  }

  return { file, pruned, userId }
}

export async function runAutomaticBackup({ actor, options = {}, runAll = false } = {}) {
  if (running) return { skipped: true, reason: 'Backup já em andamento.' }

  status.running = true
  status.lastRunAt = new Date().toISOString()
  status.lastError = null

  const task = runAll
    ? runDailyBackupsForAllUsers({ options, client: options.client })
    : writeDailyBackup({ actor, ...options })

  running = task
    .then(result => {
      status.lastSuccessAt = new Date().toISOString()
      status.lastFile = Array.isArray(result)
        ? (result.find(item => item.file)?.file ?? null)
        : result.file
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

/**
 * Backup diário de todos os usuários, um por vez (sequencial: cada snapshot
 * lê várias tabelas e um client de transação não aceita concorrência).
 * A falha de um usuário não interrompe os demais.
 */
export async function runDailyBackupsForAllUsers({ options = {}, client } = {}) {
  const db = client || prisma
  const users = await db.user.findMany({ select: { id: true } })
  const results = []
  for (const user of users) {
    try {
      const result = await writeDailyBackup({ actor: { userId: user.id }, ...options, client: db })
      results.push({ userId: user.id, file: result.file, pruned: result.pruned })
    } catch (error) {
      results.push({ userId: user.id, error: error.message })
      console.error(`Falha no backup do usuário ${user.id}:`, error.message)
    }
  }
  return results
}

export function startAutomaticBackup({
  actor,
  intervalMs = Number(process.env.BACKUP_INTERVAL_MS) || DAY_MS
} = {}) {
  if (timer || initialTimer) {
    return { started: false, reason: 'Rotina de backup já iniciada.', intervalMs: status.intervalMs }
  }

  if (!actor && process.env.BACKUP_SCHEDULER_ENABLED === 'false') {
    return {
      started: false,
      reason: 'Backup automático desativado por BACKUP_SCHEDULER_ENABLED=false.',
      intervalMs: null
    }
  }

  const tick = () => {
    const run = actor
      ? runAutomaticBackup({ actor })
      : runAutomaticBackup({
          options: {},
          runAll: true
        })
    run.catch(error => {
      console.error('Falha no backup automático:', error.message)
    })
  }

  // Primeiro backup 30s após o servidor subir; depois a cada intervalo.
  initialTimer = setTimeout(tick, 30000)
  initialTimer.unref?.()
  timer = setInterval(tick, intervalMs)
  timer.unref?.()
  status.intervalMs = intervalMs

  return { started: true, intervalMs, scope: actor ? 'user' : 'all-users' }
}

export function stopAutomaticBackup() {
  if (initialTimer) clearTimeout(initialTimer)
  if (timer) clearInterval(timer)
  initialTimer = null
  timer = null
  status.intervalMs = null
}
