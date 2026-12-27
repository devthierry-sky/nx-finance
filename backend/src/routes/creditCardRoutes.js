import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../lib/prisma.js'

const router = Router()
const cardSchema = z.object({
  name: z.string().trim().min(1).max(80),
  brand: z.string().trim().max(40).optional().nullable(),
  lastFour: z.string().regex(/^\d{4}$/).optional().nullable(),
  creditLimit: z.number().positive().max(9999999999).optional().nullable(),
  closingDay: z.number().int().min(1).max(31),
  dueDay: z.number().int().min(1).max(31),
  color: z.string().max(32).optional().nullable()
})

router.get('/', async (req, res, next) => {
  try {
    const cards = await prisma.creditCard.findMany({ where: { userId: req.auth.userId }, orderBy: { createdAt: 'asc' } })
    res.json(cards.map(card => ({ ...card, creditLimit: card.creditLimit == null ? null : Number(card.creditLimit) })))
  } catch (error) { next(error) }
})
router.post('/', async (req, res, next) => {
  const parsed = cardSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: 'Confira os dados do cartão.', code: 'INVALID_CREDIT_CARD' })
  try {
    const card = await prisma.creditCard.create({ data: { ...parsed.data, userId: req.auth.userId } })
    res.status(201).json({ ...card, creditLimit: card.creditLimit == null ? null : Number(card.creditLimit) })
  } catch (error) { next(error) }
})
router.put('/:id', async (req, res, next) => {
  const parsed = cardSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: 'Confira os dados do cartão.', code: 'INVALID_CREDIT_CARD' })
  try {
    const result = await prisma.creditCard.updateMany({ where: { id: req.params.id, userId: req.auth.userId }, data: parsed.data })
    if (!result.count) return res.status(404).json({ error: 'Cartão não encontrado.' })
    const card = await prisma.creditCard.findFirst({ where: { id: req.params.id, userId: req.auth.userId } })
    res.json({ ...card, creditLimit: card.creditLimit == null ? null : Number(card.creditLimit) })
  } catch (error) { next(error) }
})
router.delete('/:id', async (req, res, next) => {
  try {
    const result = await prisma.creditCard.deleteMany({ where: { id: req.params.id, userId: req.auth.userId } })
    if (!result.count) return res.status(404).json({ error: 'Cartão não encontrado.' })
    res.status(204).end()
  } catch (error) { next(error) }
})
export default router
