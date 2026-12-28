import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../lib/prisma.js'
import { recordAuditEvent } from '../services/auditEventService.js'
import { listCreditCardInvoices, setCreditCardInvoicePaid } from '../services/creditCardInvoiceService.js'

const router = Router()
const invoicePaymentSchema = z.object({ paid: z.boolean() })
const cardSchema = z.object({
  name: z.string().trim().min(1).max(80),
  brand: z.string().trim().max(40).optional().nullable(),
  lastFour: z.string().regex(/^\d{4}$/).optional().nullable(),
  creditLimit: z.number().positive().max(9999999999).optional().nullable(),
  closingDay: z.number().int().min(1).max(31),
  dueDay: z.number().int().min(1).max(31),
  color: z.string().max(32).optional().nullable()
})

router.get('/invoices', async (req, res, next) => {
  try {
    const invoices = await listCreditCardInvoices(req.auth, { from: req.query.from, to: req.query.to })
    return res.json(invoices)
  } catch (error) {
    if (error.statusCode) return res.status(error.statusCode).json({ error: error.message, code: error.code })
    return next(error)
  }
})

router.patch('/invoices/:creditCardId/:periodEnd/payment', async (req, res, next) => {
  const parsed = invoicePaymentSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: 'Informe se a fatura está paga.', code: 'INVALID_INVOICE_PAYMENT' })
  try {
    const result = await setCreditCardInvoicePaid(req.auth, {
      creditCardId: req.params.creditCardId,
      periodEnd: req.params.periodEnd,
      paid: parsed.data.paid
    })
    await recordAuditEvent(req.auth.userId, parsed.data.paid ? 'credit_card_invoice.paid' : 'credit_card_invoice.reopened', {
      creditCardId: req.params.creditCardId,
      periodEnd: req.params.periodEnd
    })
    return res.json(result)
  } catch (error) {
    if (error.statusCode) return res.status(error.statusCode).json({ error: error.message, code: error.code })
    return next(error)
  }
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
    await recordAuditEvent(req.auth.userId, 'credit_card.created', { creditCardId: card.id })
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
    await recordAuditEvent(req.auth.userId, 'credit_card.updated', { creditCardId: card.id })
    res.json({ ...card, creditLimit: card.creditLimit == null ? null : Number(card.creditLimit) })
  } catch (error) { next(error) }
})
router.delete('/:id', async (req, res, next) => {
  try {
    const result = await prisma.creditCard.deleteMany({ where: { id: req.params.id, userId: req.auth.userId } })
    if (!result.count) return res.status(404).json({ error: 'Cartão não encontrado.' })
    await recordAuditEvent(req.auth.userId, 'credit_card.deleted', { creditCardId: req.params.id })
    res.status(204).end()
  } catch (error) { next(error) }
})
export default router
