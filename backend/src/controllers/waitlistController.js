import { logger } from '../lib/logger.js'
import { createWaitlistEntry, waitlistLimiter } from '../services/waitlistService.js'

export { waitlistLimiter }

export async function waitlistHandler(req, res) {
  try {
    const { email, name } = req.body || {}

    const result = await createWaitlistEntry({
      email,
      name,
      source: 'landing',
      ip: req.socket?.remoteAddress
    })

    return res.status(201).json({
      ok: true,
      created: result.created,
      entry: {
        id: result.entry.id,
        email: result.entry.email,
        createdAt: result.entry.createdAt
      }
    })
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({ error: error.message, code: error.code })
    }
    logger.error({ err: error }, 'Waitlist error')
    return res.status(500).json({ error: 'Erro ao inscrever na lista de espera.', code: 'WAITLIST_ERROR' })
  }
}
