import { logger } from '../lib/logger.js'
import { listAuditEvents } from '../services/auditEventService.js'

export async function getMine(req, res) {
  try {
    return res.json(await listAuditEvents(req.auth))
  } catch (error) {
    logger.error({ err: error }, 'Could not list audit events')
    return res.status(500).json({ error: 'Erro ao buscar o histórico de segurança.' })
  }
}
