import { randomUUID } from 'node:crypto'
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { prisma } from '../lib/prisma.js'

const MAX_BYTES = 8 * 1024 * 1024
const MAX_USER_BYTES = 250 * 1024 * 1024
const MAX_PER_TRANSACTION = 12
const DEFAULT_STORAGE_ROOT = fileURLToPath(new URL('../../uploads/receipts/', import.meta.url))
const STORAGE_ROOT = path.resolve(process.env.RECEIPT_STORAGE_DIR || DEFAULT_STORAGE_ROOT)
const MIME_EXTENSIONS = new Map([
  ['image/jpeg', '.jpg'],
  ['image/png', '.png'],
  ['image/webp', '.webp'],
  ['application/pdf', '.pdf']
])

export class AttachmentError extends Error {
  constructor(message, status = 400) { super(message); this.status = status }
}

function detectMime(bytes) {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg'
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return 'image/png'
  if (bytes.length >= 12 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') return 'image/webp'
  if (bytes.length >= 5 && bytes.toString('ascii', 0, 5) === '%PDF-') return 'application/pdf'
  return null
}

function safeOriginalName(name) {
  const normalized = path.basename(String(name || 'anexo')).replace(/[\u0000-\u001f<>:"/\\|?*]/g, '_').trim()
  return (normalized || 'anexo').slice(0, 180)
}

function storagePath(userId, storageKey, storageRoot = STORAGE_ROOT) {
  const userRoot = path.resolve(storageRoot, userId)
  const resolved = path.resolve(userRoot, storageKey)
  if (!resolved.startsWith(`${userRoot}${path.sep}`)) throw new AttachmentError('Anexo inválido.', 400)
  return resolved
}

export async function listAttachments(userId, transactionId, db = prisma) {
  const transaction = await db.transaction.findFirst({ where: { id: transactionId, userId }, select: { id: true } })
  if (!transaction) throw new AttachmentError('Movimentação não encontrada.', 404)
  return db.transactionAttachment.findMany({
    where: { userId, transactionId }, orderBy: { createdAt: 'asc' },
    select: { id: true, originalName: true, mimeType: true, byteSize: true, createdAt: true }
  })
}

export async function addAttachment(userId, transactionId, bytes, originalName, db = prisma) {
  if (!Buffer.isBuffer(bytes) || bytes.length === 0 || bytes.length > MAX_BYTES) throw new AttachmentError('O arquivo deve ter até 8 MB.')
  const transaction = await db.transaction.findFirst({ where: { id: transactionId, userId }, select: { id: true } })
  if (!transaction) throw new AttachmentError('Movimentação não encontrada.', 404)
  const mimeType = detectMime(bytes)
  if (!mimeType) throw new AttachmentError('Formato inválido. Envie uma imagem JPEG, PNG, WebP ou PDF.')

  const transactionAttachmentCount = await db.transactionAttachment.count({ where: { userId, transactionId } })
  if (transactionAttachmentCount >= MAX_PER_TRANSACTION) {
    throw new AttachmentError(`Cada movimentação pode ter no máximo ${MAX_PER_TRANSACTION} anexos.`, 409)
  }
  const userAttachmentBytes = await db.transactionAttachment.aggregate({
    where: { userId },
    _sum: { byteSize: true }
  })
  if ((userAttachmentBytes._sum.byteSize || 0) + bytes.length > MAX_USER_BYTES) {
    throw new AttachmentError('O limite total de 250 MB de anexos por usuário foi atingido.', 413)
  }

  const storageKey = `${randomUUID()}${MIME_EXTENSIONS.get(mimeType)}`
  const folder = path.dirname(storagePath(userId, storageKey))
  await mkdir(folder, { recursive: true })
  await writeFile(storagePath(userId, storageKey), bytes, { flag: 'wx', mode: 0o600 })
  try {
    const attachment = await db.transactionAttachment.create({
      data: { userId, transactionId, storageKey, originalName: safeOriginalName(originalName), mimeType, byteSize: bytes.length },
      select: { id: true, originalName: true, mimeType: true, byteSize: true, createdAt: true }
    })
    return attachment
  } catch (error) {
    await unlink(storagePath(userId, storageKey)).catch(() => {})
    throw error
  }
}

export async function getAttachment(userId, attachmentId, db = prisma) {
  const attachment = await db.transactionAttachment.findFirst({ where: { id: attachmentId, userId } })
  if (!attachment) throw new AttachmentError('Anexo não encontrado.', 404)
  const bytes = await readFile(storagePath(userId, attachment.storageKey))
  return { attachment, bytes }
}

export async function removeAttachment(userId, attachmentId, db = prisma) {
  const attachment = await db.transactionAttachment.findFirst({ where: { id: attachmentId, userId } })
  if (!attachment) throw new AttachmentError('Anexo não encontrado.', 404)
  await db.transactionAttachment.delete({ where: { id: attachment.id } })
  await unlink(storagePath(userId, attachment.storageKey)).catch(() => {})
}

export async function getStoredAttachmentKeys(userId, { transactionId, db = prisma } = {}) {
  const rows = await db.transactionAttachment.findMany({
    where: { userId, ...(transactionId ? { transactionId } : {}) },
    select: { storageKey: true }
  })
  return rows.map(row => row.storageKey)
}

export async function removeStoredAttachmentFiles(userId, storageKeys = []) {
  await Promise.all(storageKeys.map(key => unlink(storagePath(userId, key)).catch(() => {})))
}

export async function exportAttachmentsForBackup(userId, db = prisma) {
  const rows = await db.transactionAttachment.findMany({
    where: { userId },
    select: { storageKey: true, byteSize: true, mimeType: true }
  })
  return Promise.all(rows.map(async row => ({
    storageKey: row.storageKey,
    byteSize: row.byteSize,
    mimeType: row.mimeType,
    data: (await readFile(storagePath(userId, row.storageKey))).toString('base64')
  })))
}

export async function restoreAttachmentsFromBackup(userId, items, { db = prisma, storageRoot = STORAGE_ROOT } = {}) {
  if (!Array.isArray(items)) throw new TypeError('Attachment backup payload is invalid.')
  const rows = await db.transactionAttachment.findMany({
    where: { userId },
    select: { storageKey: true, byteSize: true, mimeType: true }
  })
  const itemByKey = new Map(items.map(item => [item.storageKey, item]))
  if (itemByKey.size !== items.length || rows.length !== items.length) {
    throw new Error('Attachment metadata and encrypted media backup do not match.')
  }
  for (const row of rows) {
    const item = itemByKey.get(row.storageKey)
    if (!item || item.byteSize !== row.byteSize || item.mimeType !== row.mimeType || typeof item.data !== 'string') {
      throw new Error('Attachment metadata and encrypted media backup do not match.')
    }
    const bytes = Buffer.from(item.data, 'base64')
    if (bytes.length !== row.byteSize || detectMime(bytes) !== row.mimeType) {
      throw new Error('Attachment bytes failed integrity checks during restore.')
    }
    const target = storagePath(userId, row.storageKey, storageRoot)
    await mkdir(path.dirname(target), { recursive: true })
    await writeFile(target, bytes, { flag: 'w', mode: 0o600 })
  }
  return rows.length
}

export const transactionAttachmentInternals = { MAX_BYTES, MAX_USER_BYTES, MAX_PER_TRANSACTION, detectMime, safeOriginalName, storagePath }
