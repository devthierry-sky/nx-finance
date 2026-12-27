import { logger } from '../lib/logger.js'
import {
  exportSnapshot,
  importSnapshot,
  resetAllData,
  validateImportPayload,
  MaintenanceError
} from '../services/maintenanceService.js'
import { ScopingError } from '../lib/scoping.js'
import { recordAuditEvent } from '../services/auditEventService.js'

function handleError(error, res, action) {
  if (error instanceof MaintenanceError) {
    return res.status(error.statusCode ?? 400).json({
      error: error.message,
      details: error.details ?? undefined
    })
  }
  if (error instanceof ScopingError) {
    return res.status(error.statusCode).json({ error: error.message, code: error.code })
  }

  logger.error({ err: error })
  return res.status(500).json({ error: action })
}

export async function exportData(req, res) {
  try {
    const snapshot = await exportSnapshot(req.auth)
    await recordAuditEvent(req.auth.userId, 'data.export')
    return res.status(200).json(snapshot)
  } catch (error) {
    return handleError(error, res, 'Erro ao exportar dados.')
  }
}

export async function importData(req, res) {
  try {
    const payload = validateImportPayload(req.body)
    const report = await importSnapshot(payload, { actor: req.auth })
    await recordAuditEvent(req.auth.userId, 'data.import')
    return res.status(200).json(report)
  } catch (error) {
    return handleError(error, res, 'Erro ao importar dados.')
  }
}

export async function resetData(req, res) {
  if (req.body?.confirmation !== 'APAGAR') {
    return res.status(400).json({
      error: 'Para apagar todos os dados confirme digitando APAGAR.'
    })
  }

  try {
    const result = await resetAllData({ actor: req.auth })
    await recordAuditEvent(req.auth.userId, 'data.reset', result)
    return res.status(200).json({
      message: 'Todos os dados financeiros foram apagados.',
      ...result
    })
  } catch (error) {
    return handleError(error, res, 'Erro ao apagar dados.')
  }
}
