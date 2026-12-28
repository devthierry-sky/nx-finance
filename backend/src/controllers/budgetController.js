import { logger } from '../lib/logger.js'
import { z } from 'zod'
import * as budgetService from '../services/budgetService.js'
import { ScopingError } from '../lib/scoping.js'
import { recordAuditEvent } from '../services/auditEventService.js'

const monthYearSchema = z.string().regex(
  /^\d{4}-(0[1-9]|1[0-2])$/,
  'O mês deve estar no formato YYYY-MM.'
)

const budgetSchema = z.object({
  monthYear: monthYearSchema,
  categoryId: z.string().uuid().nullable().optional(),
  limit: z.union([
    z.string().regex(/^\d+(\.\d{1,2})?$/, 'Valor inválido.'),
    z.number().finite()
  ]).transform(value =>
    typeof value === 'number' ? value.toFixed(2) : value
  ).refine(value => Number(value) > 0, 'O limite deve ser maior que zero.')
})

function handleServiceError(error, res, action) {
  if (error instanceof ScopingError) {
    const status = error.statusCode === 401 ? 401 : 404
    return res.status(status).json({
      error: status === 401 ? 'Autenticação necessária.' : 'Orçamento não encontrado.'
    })
  }

  if (error.code === 'P2025') {
    return res.status(404).json({ error: 'Orçamento não encontrado.' })
  }

  if (error.code === 'CATEGORY_NOT_FOUND') {
    return res.status(404).json({ error: 'Categoria não encontrada.' })
  }

  if (error.code === 'INVALID_CATEGORY_TYPE') {
    return res.status(400).json({
      error: 'O orçamento deve utilizar uma categoria de despesa.'
    })
  }

  if (error.code === 'BUDGET_CONFLICT' || error.code === 'P2002') {
    return res.status(409).json({
      error: 'Já existe um orçamento para esta categoria neste mês.'
    })
  }

  logger.error({ err: error })
  return res.status(500).json({ error: `Erro ao ${action} orçamento.` })
}

export async function getAll(req, res) {
  try {
    const budgets = await budgetService.getAllBudgets(req.auth)
    return res.status(200).json(budgets)
  } catch (error) {
    return handleServiceError(error, res, 'buscar')
  }
}

export async function getById(req, res) {
  try {
    const budget = await budgetService.getBudgetById(req.params.id, req.auth)

    if (!budget) {
      return res.status(404).json({ error: 'Orçamento não encontrado.' })
    }

    return res.status(200).json(budget)
  } catch (error) {
    return handleServiceError(error, res, 'buscar')
  }
}

export async function getByMonth(req, res) {
  const validation = monthYearSchema.safeParse(req.params.monthYear)

  if (!validation.success) {
    return res.status(400).json({
      error: 'Mês inválido. Utilize o formato YYYY-MM.'
    })
  }

  try {
    const budgets = await budgetService.getBudgetsByMonth(validation.data, req.auth)
    return res.status(200).json(budgets)
  } catch (error) {
    return handleServiceError(error, res, 'buscar')
  }
}

export async function copyFromMonth(req, res) {
  const schema = z.object({ sourceMonth: monthYearSchema, targetMonth: monthYearSchema })
  const validation = schema.safeParse(req.body)
  if (!validation.success) return res.status(400).json({ error: 'Informe os meses de origem e destino no formato YYYY-MM.' })
  try {
    return res.json(await budgetService.copyBudgets(validation.data, req.auth))
  } catch (error) {
    if (error.code === 'INVALID_BUDGET_COPY') return res.status(400).json({ error: error.message })
    return handleServiceError(error, res, 'copiar')
  }
}

export async function create(req, res) {
  const validation = budgetSchema.safeParse(req.body)

  if (!validation.success) {
    return res.status(400).json({
      error: 'Dados inválidos.',
      details: validation.error.flatten()
    })
  }

  try {
    const budget = await budgetService.createBudget(validation.data, req.auth)
    await recordAuditEvent(req.auth.userId, 'budget.created', { budgetId: budget.id })
    return res.status(201).json(budget)
  } catch (error) {
    return handleServiceError(error, res, 'criar')
  }
}

export async function update(req, res) {
  const validation = budgetSchema.safeParse(req.body)

  if (!validation.success) {
    return res.status(400).json({
      error: 'Dados inválidos.',
      details: validation.error.flatten()
    })
  }

  try {
    const budget = await budgetService.updateBudget(
      req.params.id,
      validation.data,
      req.auth
    )
    await recordAuditEvent(req.auth.userId, 'budget.updated', { budgetId: budget.id })

    return res.status(200).json(budget)
  } catch (error) {
    return handleServiceError(error, res, 'atualizar')
  }
}

export async function remove(req, res) {
  try {
    await budgetService.deleteBudget(req.params.id, req.auth)
    await recordAuditEvent(req.auth.userId, 'budget.deleted', { budgetId: req.params.id })

    return res.status(200).json({
      message: 'Orçamento excluído com sucesso.'
    })
  } catch (error) {
    return handleServiceError(error, res, 'excluir')
  }
}
