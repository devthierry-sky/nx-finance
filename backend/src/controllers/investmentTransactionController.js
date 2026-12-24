import { z } from 'zod'
import * as ledger from '../services/investmentLedgerService.js'
import { sendInvestmentError } from '../lib/apiErrors.js'
import { dateOnlySchema, nonNegativeNumberInput, positiveNumberInput, parseOrRespond } from '../lib/validation.js'

const operationSchema = z.object({
  type: z.enum(['buy', 'sell', 'contribution', 'redemption', 'initial_position']),
  date: dateOnlySchema,
  quantity: positiveNumberInput.nullable().optional(),
  unitPrice: positiveNumberInput.nullable().optional(),
  amount: positiveNumberInput.nullable().optional(),
  fees: nonNegativeNumberInput.optional().default(0),
  notes: z.string().max(2000).nullable().optional()
})

export async function listAll(req, res) {
  try {
    const operations = await ledger.listInvestmentTransactions(req.auth)
    return res.status(200).json(operations)
  } catch (error) {
    return sendInvestmentError(error, res, 'Erro ao listar operações.')
  }
}

export async function listByInvestment(req, res) {
  try {
    const operations = await ledger.listInvestmentTransactions(req.auth, req.params.id)
    return res.status(200).json(operations)
  } catch (error) {
    return sendInvestmentError(error, res, 'Erro ao listar operações.')
  }
}

export async function create(req, res) {
  const data = parseOrRespond(operationSchema, req.body, res)
  if (!data) return

  try {
    const operation = await ledger.createInvestmentTransaction(req.auth, req.params.id, data)
    return res.status(201).json(operation)
  } catch (error) {
    return sendInvestmentError(error, res, 'Erro ao criar operação.')
  }
}

export async function update(req, res) {
  const data = parseOrRespond(operationSchema, req.body, res)
  if (!data) return

  try {
    const operation = await ledger.updateInvestmentTransaction(req.auth, req.params.id, req.params.transactionId, data)
    return res.status(200).json(operation)
  } catch (error) {
    return sendInvestmentError(error, res, 'Erro ao atualizar operação.')
  }
}

export async function remove(req, res) {
  try {
    await ledger.deleteInvestmentTransaction(req.auth, req.params.id, req.params.transactionId)
    return res.status(200).json({ message: 'Operação excluída com sucesso.' })
  } catch (error) {
    return sendInvestmentError(error, res, 'Erro ao excluir operação.')
  }
}
