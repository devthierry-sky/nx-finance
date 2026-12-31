import { logger } from '../lib/logger.js'
import { z } from 'zod'
import * as transactionService from '../services/transactionService.js'
import { parseTransactionPagination } from '../lib/transactionPagination.js'
import { ScopingError } from '../lib/scoping.js'
import { recordAuditEvent } from '../services/auditEventService.js'
import { getStoredAttachmentKeys, removeStoredAttachmentFiles } from '../services/transactionAttachmentService.js'

const dateSchema = z.string().regex(
  /^\d{4}-\d{2}-\d{2}$/,
  'Data inválida. Use YYYY-MM-DD.'
).refine(value => {
  const date = new Date(`${value}T00:00:00.000Z`)
  return !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
}, 'Data inválida.')

const transactionSchema = z.object({
  description: z.string().trim().min(1).max(100),
  amount: z.union([
    z.string().regex(
      /^\d+(\.\d{1,2})?$/,
      'Valor inválido. Use o formato decimal.'
    ),
    z.number().finite().positive()
  ]).transform(value =>
    typeof value === 'number' ? value.toFixed(2) : value
  ).refine(
    value => Number(value) > 0,
    'O valor deve ser positivo.'
  ),
  type: z.enum(['income', 'expense', 'investment']),
  date: dateSchema,
  categoryId: z.string().uuid().nullable().optional(),
  notes: z.string().max(2000).nullable().optional(),
  recurringBillId: z.string().uuid().nullable().optional(),
  recurringOccurrenceDate: dateSchema.nullable().optional(),
  investmentId: z.string().uuid().nullable().optional(),
  creditCardId: z.string().uuid().nullable().optional(),
  endDate: dateSchema.nullable().optional()
})
const installmentBatchSchema = z.object({
  transactions: z.array(transactionSchema).min(2).max(120)
})

export function isValidInstallmentBatch(transactions) {
  if (!Array.isArray(transactions) || transactions.length < 2 || transactions.length > 120) return false
  const total = transactions.length
  const firstMatch = /^(.*) \((\d+)\/(\d+)\)$/.exec(transactions[0].description)
  const batchBase = firstMatch?.[1]
  const hasValidNumbering = Boolean(
    firstMatch &&
    firstMatch[2] === '1' &&
    firstMatch[3] === String(total) &&
    batchBase &&
    !/\s\(\d+\/\d+\)$/.test(batchBase) &&
    transactions.every((item, index) => item.description === `${batchBase} (${index + 1}/${total})`)
  )
  const first = transactions[0]
  const commonFields = ['type', 'categoryId', 'notes', 'recurringBillId', 'recurringOccurrenceDate', 'investmentId', 'creditCardId', 'endDate']
  const hasMatchingFields = transactions.every(item =>
    commonFields.every(field => (item[field] ?? null) === (first[field] ?? null))
  )
  const amountCents = transactions.map(item => Math.round(Number(item.amount) * 100))
  const hasValidAmounts = amountCents.every(amount => amount > 0) &&
    Math.max(...amountCents) - Math.min(...amountCents) <= 1
  const hasValidDates = Boolean(
    first.endDate &&
    transactions.every((item, index) =>
      item.endDate === first.endDate &&
      item.date <= first.endDate &&
      (index === 0 || item.date > transactions[index - 1].date)
    )
  )

  return hasValidNumbering && hasMatchingFields && hasValidAmounts && hasValidDates
}

export function handleError(error, res, action) {
  if (error instanceof ScopingError) {
    const status = error.statusCode === 401 ? 401 : 404
    return res.status(status).json({
      error: status === 401 ? 'Autenticação necessária.' : 'Movimentação não encontrada.'
    })
  }

  if (error.message === 'INVALID_CATEGORY') {
    return res.status(400).json({
      error: 'Categoria inexistente ou incompatível com o tipo de movimentação.'
    })
  }

  if (error.message === 'INVALID_INVESTMENT') {
    return res.status(400).json({
      error: 'Aportes só podem ser vinculados a investimentos em movimentações do tipo investimento.'
    })
  }

  if (error.message === 'INVALID_CREDIT_CARD') {
    return res.status(400).json({ error: 'Cartão inexistente, de outra conta, ou usado em movimentação que não é despesa.' })
  }

  if (error.message === 'INVALID_RECURRING_LINK') {
    return res.status(400).json({
      error: 'Informe a conta recorrente e a data da ocorrência juntas.'
    })
  }

  if (error.message === 'RECURRING_LINK_REQUIRES_EXPENSE') {
    return res.status(400).json({
      error: 'Ocorrências recorrentes só podem ser vinculadas a movimentações do tipo despesa.'
    })
  }

  if (error.message === 'RECURRING_LINK_LOCKED') {
    return res.status(400).json({
      error: 'O vínculo com conta recorrente não pode ser alterado por esta movimentação. Use a página de contas recorrentes.'
    })
  }

  if (error.message === 'DUPLICATE_OCCURRENCE' || error.code === 'P2002') {
    return res.status(409).json({
      error: 'Já existe uma movimentação para esta ocorrência.'
    })
  }

  if (error.code === 'P2034') {
    return res.status(409).json({
      error: 'Conflito ao salvar a movimentação. Tente novamente.'
    })
  }

  if (error.code === 'P2025') {
    return res.status(404).json({
      error: 'Movimentação não encontrada.'
    })
  }

  if (error.code === 'P2003') {
    return res.status(400).json({
      error: 'Uma das referências informadas não existe.'
    })
  }

  logger.error({ err: error })
  return res.status(500).json({ error: action })
}

export async function getAll(req, res) {
  const pagination = parseTransactionPagination(req.query)
  if (!pagination.success) {
    return res.status(400).json({
      error: 'Parâmetros de paginação inválidos. Informe page e pageSize inteiros positivos; pageSize deve ser no máximo 100.'
    })
  }

  try {
    const transactions = await transactionService.getAllTransactions(req.auth, pagination.data)
    return res.status(200).json(transactions)
  } catch (error) {
    return handleError(error, res, 'Erro ao buscar movimentações.')
  }
}

export async function getCategoryStats(req, res) {
  try {
    const stats = await transactionService.getTransactionCategoryStats(req.auth)
    return res.status(200).json(stats)
  } catch (error) {
    return handleError(error, res, 'Erro ao resumir movimentações por categoria.')
  }
}

export async function getById(req, res) {
  try {
    const transaction = await transactionService.getTransactionById(req.params.id, req.auth)

    if (!transaction) {
      return res.status(404).json({ error: 'Movimentação não encontrada.' })
    }

    return res.status(200).json(transaction)
  } catch (error) {
    return handleError(error, res, 'Erro ao buscar movimentação.')
  }
}

export async function create(req, res) {
  const validation = transactionSchema.safeParse(req.body)

  if (!validation.success) {
    return res.status(400).json({
      error: 'Dados inválidos.',
      details: validation.error.flatten()
    })
  }

  try {
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date())
    if (validation.data.date > today && (!validation.data.endDate || validation.data.endDate < validation.data.date)) {
      return res.status(400).json({ error: 'Para lançar uma data futura, informe também a data final.' })
    }
    const transaction = await transactionService.createTransaction(validation.data, req.auth)
    await recordAuditEvent(req.auth.userId, 'transaction.created', { transactionId: transaction.id })
    return res.status(201).json(transaction)
  } catch (error) {
    return handleError(error, res, 'Erro ao criar movimentação.')
  }
}

export async function createInstallments(req, res) {
  const validation = installmentBatchSchema.safeParse(req.body)
  if (!validation.success) {
    return res.status(400).json({ error: 'Parcelamento inválido.' })
  }

  const transactions = validation.data.transactions
  if (!isValidInstallmentBatch(transactions)) {
    return res.status(400).json({ error: 'Parcelamento inválido. Confira numeração, valores e datas.' })
  }

  try {
    const created = await transactionService.createTransactionBatch(transactions, req.auth)
    await Promise.all(created.map(transaction =>
      recordAuditEvent(req.auth.userId, 'transaction.created', { transactionId: transaction.id })
    ))
    return res.status(201).json(created)
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({ error: error.message, code: error.code })
    }
    return handleError(error, res, 'Erro ao criar o parcelamento.')
  }
}

export async function update(req, res) {
  const validation = transactionSchema.safeParse(req.body)

  if (!validation.success) {
    return res.status(400).json({
      error: 'Dados inválidos.',
      details: validation.error.flatten()
    })
  }

  try {
    const transaction = await transactionService.updateTransaction(
      req.params.id,
      validation.data,
      req.auth
    )
    await recordAuditEvent(req.auth.userId, 'transaction.updated', { transactionId: transaction.id })

    return res.status(200).json(transaction)
  } catch (error) {
    return handleError(error, res, 'Erro ao atualizar movimentação.')
  }
}

export async function remove(req, res) {
  try {
    const attachmentKeys = await getStoredAttachmentKeys(req.auth.userId, { transactionId: req.params.id })
    await transactionService.deleteTransaction(req.params.id, req.auth)
    await removeStoredAttachmentFiles(req.auth.userId, attachmentKeys)
    await recordAuditEvent(req.auth.userId, 'transaction.deleted', { transactionId: req.params.id })

    return res.status(200).json({
      message: 'Movimentação excluída com sucesso.'
    })
  } catch (error) {
    return handleError(error, res, 'Erro ao excluir movimentação.')
  }
}
