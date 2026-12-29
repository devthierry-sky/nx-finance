import { logger } from '../lib/logger.js'
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from 'node:crypto'
import { access, mkdir, readdir, readFile, rename, rm, unlink, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import { exportSnapshot } from './maintenanceService.js'
import { exportAttachmentsForBackup } from './transactionAttachmentService.js'
import { assertActor } from '../lib/scoping.js'
import { prisma } from '../lib/prisma.js'

const DEFAULT_DIRECTORY = fileURLToPath(new URL('../../backups', import.meta.url))
const DAY_MS = 24 * 60 * 60 * 1000
const BACKUP_MAGIC = Buffer.from('NXB1')

function backupEncryptionKey(env = process.env) {
  const value = env.BACKUP_ENCRYPTION_KEY || ''
  if (!/^[a-f\d]{64}$/i.test(value)) {
    const error = new Error('BACKUP_ENCRYPTION_KEY deve conter 64 caracteres hexadecimais; backup sem chave foi bloqueado.')
    error.code = 'BACKUP_ENCRYPTION_KEY_REQUIRED'
    throw error
  }
  return Buffer.from(value, 'hex')
}

function encryptBackup(json, env = process.env) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', backupEncryptionKey(env), iv)
  const encrypted = Buffer.concat([cipher.update(json, 'utf8'), cipher.final()])
  return Buffer.concat([BACKUP_MAGIC, iv, cipher.getAuthTag(), encrypted])
}

export function decryptBackupPayload(payload, env = process.env) {
  if (!Buffer.isBuffer(payload) || payload.length < 32 || !payload.subarray(0, 4).equals(BACKUP_MAGIC)) {
    throw new Error('Invalid encrypted backup format.')
  }
  const decipher = createDecipheriv('aes-256-gcm', backupEncryptionKey(env), payload.subarray(4, 16))
  decipher.setAuthTag(payload.subarray(16, 32))
  return Buffer.concat([decipher.update(payload.subarray(32)), decipher.final()]).toString('utf8')
}

export async function encryptLegacyAutomaticBackups({ directory = DEFAULT_DIRECTORY } = {}) {
  const root = resolve(directory)
  let entries
  try { entries = await readdir(root, { withFileTypes: true }) }
  catch (error) { if (error?.code === 'ENOENT') return 0; throw error }
  let converted = 0
  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    const userDir = resolve(root, entry.name)
    if (dirname(userDir) !== root) continue
    for (const name of await readdir(userDir)) {
      if (!/^monevo-backup-\d{4}-\d{2}-\d{2}\.json$/.test(name)) continue
      const source = join(userDir, name)
      const target = `${source}.enc`
      const plaintext = await readFile(source, 'utf8')
      let encryptedExists = false
      try { await access(target); encryptedExists = true } catch (error) { if (error?.code !== 'ENOENT') throw error }
      if (encryptedExists) {
        if (decryptBackupPayload(await readFile(target)) !== plaintext) throw new Error(`Encrypted backup verification failed: ${name}`)
      } else {
        const temporary = `${target}.${randomBytes(8).toString('hex')}.tmp`
        try {
          const ciphertext = encryptBackup(plaintext)
          await writeFile(temporary, ciphertext, { flag: 'wx' })
          if (decryptBackupPayload(await readFile(temporary)) !== plaintext) throw new Error(`Encrypted backup verification failed: ${name}`)
          await rename(temporary, target)
        } catch (error) {
          await unlink(temporary).catch(() => {})
          throw error
        }
      }
      await unlink(source)
      converted += 1
    }
  }
  return converted
}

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

export async function removeUserBackups(userId) {
  if (typeof userId !== 'string' || !userId || userId.includes('/') || userId.includes('\\') || userId === '.' || userId === '..') {
    throw new TypeError('Invalid backup owner identifier.')
  }
  const root = resolve(DEFAULT_DIRECTORY)
  const target = resolve(root, userId)
  if (dirname(target) !== root) throw new TypeError('Backup path escapes the configured directory.')
  await rm(target, { recursive: true, force: true })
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
  backupEncryptionKey()
  const userDir = join(directory || DEFAULT_DIRECTORY, userId)

  await mkdir(userDir, { recursive: true })

  const snapshot = await exportSnapshot(actor, client, { includeAttachmentMetadata: true })
  const dateKey = now.toISOString().slice(0, 10)
  const file = join(userDir, `monevo-backup-${dateKey}.json.enc`)

  const encryptedBackup = encryptBackup(JSON.stringify({ ...snapshot, kind: 'automatic', createdAt: now.toISOString() }, null, 2))
  await writeFile(file, encryptedBackup)

  const attachments = await exportAttachmentsForBackup(userId, client || prisma)
  const attachmentsFile = join(userDir, `monevo-attachments-${dateKey}.json.gz.enc`)
  const compressed = gzipSync(JSON.stringify({ version: 1, attachments }))
  await writeFile(attachmentsFile, encryptBackup(compressed.toString('base64')))

  const cutoff = new Date(now.getTime() - retentionDays * DAY_MS)
    .toISOString()
    .slice(0, 10)
  let pruned = 0

  for (const name of await readdir(userDir)) {
    const match = /^monevo-(?:backup|attachments)-(\d{4}-\d{2}-\d{2})\.json(?:\.gz)?(?:\.enc)?$/.exec(name)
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
      if (attachmentsFile) await uploadBackupToS3(attachmentsFile, { userId, dateKey, kind: 'attachments' })
    } catch (error) {
      logger.error({ err: error, userId }, 'Falha no espelhamento do backup (S3)')
    }
  }

  return { file, attachmentsFile, attachmentCount: attachments.length, pruned, userId, ...(s3Key ? { s3Key } : {}) }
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
export async function uploadBackupToS3(filePath, { userId, dateKey, kind = 'backup', env = process.env, fetchImpl = fetch, now = new Date() } = {}) {
  const bucket = env.BACKUP_S3_BUCKET
  const region = env.BACKUP_S3_REGION || 'us-east-1'
  const endpoint = (env.BACKUP_S3_ENDPOINT || `https://s3.${region}.amazonaws.com`).replace(/\/+$/, '')
  const filename = kind === 'attachments' ? `monevo-attachments-${dateKey}.json.gz.enc` : `monevo-backup-${dateKey}.json.enc`
  const key = `${userId}/${filename}`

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
      'content-type': 'application/octet-stream',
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
      const failedUsers = Array.isArray(result) ? result.filter(item => item.error).length : 0
      if (failedUsers) status.lastError = `${failedUsers} user backup(s) failed.`
      else status.lastSuccessAt = new Date().toISOString()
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

  try { backupEncryptionKey() } catch (error) {
    status.intervalMs = null
    status.lastError = error.message
    return { started: false, reason: error.message, intervalMs: null }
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
