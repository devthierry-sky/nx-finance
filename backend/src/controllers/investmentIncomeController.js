import { z } from 'zod'
import * as ledger from '../services/investmentLedgerService.js'
import { syncDividends } from '../services/marketData/marketDataService.js'
import { sendInvestmentError } from '../lib/apiErrors.js'
import { dateOnlySchema, nonNegativeNumberInput, parseOrRespond } from '../lib/validation.js'
import { recordAuditEvent } from '../services/auditEventService.js'

const incomeSchema = z.object({
  type: z.enum(['dividend', 'jcp', 'fii_yield', 'other']),
  exDate: dateOnlySchema.nullable().optional(),
  paymentDate: dateOnlySchema,
  quantity: nonNegativeNumberInput.nullable().optional(),
  unitAmount: nonNegativeNumberInput.nullable().optional(),
  grossAmount: nonNegativeNumberInput.nullable().optional(),
  taxes: nonNegativeNumberInput.optional().default(0),
  status: z.enum(['pending', 'received']).optional().default('received'),
  source: z.string().max(50).optional(),
  externalId: z.string().max(200).nullable().optional(),
  notes: z.string().max(2000).nullable().optional()
})

export async function listAll(req, res) {
  try {
    const incomes = await ledger.listIncomes(req.auth, {
      investmentId: req.query.investmentId,
      status: req.query.status,
      type: req.query.type,
      year: req.query.year
    })
    return res.status(200).json(incomes)
  } catch (error) {
    return sendInvestmentError(error, res, 'Erro ao listar proventos.')
  }
}

export async function listByInvestment(req, res) {
  try {
    const incomes = await ledger.listIncomes(req.auth, { investmentId: req.params.id }, { requireInvestment: true })
    return res.status(200).json(incomes)
  } catch (error) {
    return sendInvestmentError(error, res, 'Erro ao listar proventos.')
  }
}

export async function create(req, res) {
  const data = parseOrRespond(incomeSchema, req.body, res)
  if (!data) return

  try {
    const income = await ledger.createIncome(req.auth, req.params.id, data)
    await recordAuditEvent(req.auth.userId, 'investment_income.created', { investmentId: req.params.id, incomeId: income.id })
    return res.status(201).json(income)
  } catch (error) {
    return sendInvestmentError(error, res, 'Erro ao criar provento.')
  }
}

export async function update(req, res) {
  const data = parseOrRespond(incomeSchema, req.body, res)
  if (!data) return

  try {
    const income = await ledger.updateIncome(req.auth, req.params.id, req.params.incomeId, data)
    await recordAuditEvent(req.auth.userId, 'investment_income.updated', { investmentId: req.params.id, incomeId: income.id })
    return res.status(200).json(income)
  } catch (error) {
    return sendInvestmentError(error, res, 'Erro ao atualizar provento.')
  }
}

export async function remove(req, res) {
  try {
    await ledger.deleteIncome(req.auth, req.params.id, req.params.incomeId)
    await recordAuditEvent(req.auth.userId, 'investment_income.deleted', { investmentId: req.params.id, incomeId: req.params.incomeId })
    return res.status(200).json({ message: 'Provento excluído com sucesso.' })
  } catch (error) {
    return sendInvestmentError(error, res, 'Erro ao excluir provento.')
  }
}

export async function sync(req, res) {
  try {
    const result = await syncDividends(req.auth, req.params.id)
    return res.status(200).json(result)
  } catch (error) {
    return sendInvestmentError(error, res, 'Erro ao sincronizar proventos.')
  }
}
