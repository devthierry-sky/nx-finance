import { logger } from '../lib/logger.js'
import { createHash, createHmac } from 'node:crypto'
import { mkdir, readdir, readFile, unlink, writeFile } from 'node:fs/promises'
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

  let s3Key = null
  if (isS3MirrorConfigured()) {
    try {
      const uploaded = await uploadBackupToS3(file, { userId, dateKey })
      s3Key = uploaded.key
    } catch (error) {
      logger.error({ err: error, userId }, 'Falha no espelhamento do backup (S3)')
    }
  }

  return { file, pruned, userId, ...(s3Key ? { s3Key } : {}) }
}

export function isS3MirrorConfigured(env = process.env) {
  return Boolean(env.BACKUP_S3_BUCKET && env.BACKUP_S3_ACCESS_KEY_ID && env.BACKUP_S3_SECRET_ACCESS_KEY)
}

function sha256Hex(data) {
  return createHash('sha256').update(data).digest('hex')
}

function hmac(key, data) {
  return createHmac('sha256', key).update(data).digest()
}

/**
 * Espelha o snapshot em armazenamento S3-compatível (AWS S3, R2, MinIO...)
 * via PUT assinado (SigV4), sem SDK. Configuração por BACKUP_S3_* no
 * ambiente; sem bucket/credenciais, nada é enviado. Falha aqui nunca
 * derruba o backup local (quem chama trata o erro).
 */
export async function uploadBackupToS3(filePath, { userId, dateKey, env = process.env, fetchImpl = fetch, now = new Date() } = {}) {
  const bucket = env.BACKUP_S3_BUCKET
  const region = env.BACKUP_S3_REGION || 'us-east-1'
  const endpoint = (env.BACKUP_S3_ENDPOINT || `https://s3.${region}.amazonaws.com`).replace(/\/+$/, '')
  const key = `${userId}/monevo-backup-${dateKey}.json`

  const body = await readFile(filePath)
  const payloadHash = sha256Hex(body)
  const amzDate = now.toISOString().replace(/[:\-]|\.\d{3}/g, '')
  const dateStamp = amzDate.slice(0, 8)
  const host = new URL(endpoint).host
  const canonicalUri = `/${bucket}/${key}`
  const canonicalHeaders = `host:${host}\nx-amz-content-sha256:${payloadHash}\nx-amz-date:${amzDate}\n`
  const signedHeaders = 'host;x-amz-content-sha256;x-amz-date'
  const canonicalRequest = ['PUT', canonicalUri, '', canonicalHeaders, signedHeaders, payloadHash].join('\n')
  const scope = `${dateStamp}/${region}/s3/aws4_request`
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256Hex(canonicalRequest)].join('\n')

  const signingKey = hmac(hmac(hmac(hmac(`AWS4${env.BACKUP_S3_SECRET_ACCESS_KEY}`, dateStamp), region), 's3'), 'aws4_request')
  const signature = createHmac('sha256', signingKey).update(stringToSign).digest('hex')
  const authorization = `AWS4-HMAC-SHA256 Credential=${env.BACKUP_S3_ACCESS_KEY_ID}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`

  const response = await fetchImpl(`${endpoint}${canonicalUri}`, {
    method: 'PUT',
    headers: {
      Authorization: authorization,
      'x-amz-content-sha256': payloadHash,
      'x-amz-date': amzDate,
      'content-type': 'application/json',
      'content-length': String(body.length)
    },
    body
  })
  if (!response.ok) {
    throw new Error(`Falha no upload do backup para S3 (HTTP ${response.status}).`)
  }
  return { uploaded: true, bucket, key }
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
      logger.error({ err: error, userId: user.id }, 'Falha no backup do usuário')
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
      logger.error({ err: error }, 'Falha no backup automático')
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
