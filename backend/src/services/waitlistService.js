import { prisma } from '../lib/prisma.js'
import { createRateLimiter } from '../middleware/security.js'

const waitlistLimiter = createRateLimiter({ windowMs: 60_000, max: 5 })

export { waitlistLimiter }

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export async function createWaitlistEntry({ email, name, source = 'landing', ip }) {
  if (!email || !EMAIL_REGEX.test(email)) {
    const error = new Error('E-mail inválido.')
    error.statusCode = 400
    error.code = 'INVALID_EMAIL'
    throw error
  }

  const normalized = email.toLowerCase().trim()

  try {
    const entry = await prisma.waitlist.create({
      data: {
        email: normalized,
        name: name?.trim() || null,
        source
      }
    })
    return { entry, created: true }
  } catch (error) {
    if (error.code === 'P2002') {
      const existing = await prisma.waitlist.findUnique({ where: { email: normalized } })
      return { entry: existing, created: false }
    }
    throw error
  }
}
