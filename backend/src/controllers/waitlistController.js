import { logger } from '../lib/logger.js'
import { createWaitlistEntry, waitlistLimiter } from '../services/waitlistService.js'
import { z } from 'zod'

const waitlistSchema = z.object({
  email: z.string().trim().email().max(254),
  name: z.string().trim().max(100).optional().nullable()
})

export { waitlistLimiter }

export async function waitlistHandler(req, res) {
  const parsed = waitlistSchema.safeParse(req.body)
  if (!parsed.success) {
    return res.status(400).json({ error: 'Informe um e-mail válido.', code: 'INVALID_WAITLIST_INPUT', details: parsed.error.flatten() })
  }
  try {
    const { email, name } = parsed.data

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
