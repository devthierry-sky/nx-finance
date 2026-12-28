import { addAttachment, AttachmentError, getAttachment, listAttachments, removeAttachment } from '../services/transactionAttachmentService.js'
import { recordAuditEvent } from '../services/auditEventService.js'

function handleError(error, next) {
  if (error instanceof AttachmentError) return { status: error.status, body: { error: error.message } }
  next(error)
  return null
}

export async function list(req, res, next) {
  try { return res.json({ items: await listAttachments(req.auth.userId, req.params.id) }) }
  catch (error) { const result = handleError(error, next); if (result) return res.status(result.status).json(result.body) }
}

export async function upload(req, res, next) {
  try {
    let filename = req.get('x-file-name') || 'anexo'
    try { filename = decodeURIComponent(filename) } catch {}
    const item = await addAttachment(req.auth.userId, req.params.id, req.body, filename)
    await recordAuditEvent(req.auth.userId, 'transaction.attachment_added', { transactionId: req.params.id, attachmentId: item.id, byteSize: item.byteSize })
    return res.status(201).json({ item })
  } catch (error) { const result = handleError(error, next); if (result) return res.status(result.status).json(result.body) }
}

export async function download(req, res, next) {
  try {
    const { attachment, bytes } = await getAttachment(req.auth.userId, req.params.attachmentId)
    const name = attachment.originalName.replace(/[\r\n"\\]/g, '_')
    res.set({
      'Content-Type': attachment.mimeType,
      'Content-Length': String(bytes.length),
      'Content-Disposition': `attachment; filename="${name}"`,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-store'
    })
    return res.send(bytes)
  } catch (error) { const result = handleError(error, next); if (result) return res.status(result.status).json(result.body) }
}

export async function remove(req, res, next) {
  try {
    await removeAttachment(req.auth.userId, req.params.attachmentId)
    await recordAuditEvent(req.auth.userId, 'transaction.attachment_removed', { attachmentId: req.params.attachmentId })
    return res.status(204).end()
  }
  catch (error) { const result = handleError(error, next); if (result) return res.status(result.status).json(result.body) }
}
