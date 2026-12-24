import { z } from 'zod'
import * as ledger from '../services/investmentLedgerService.js'
import { sendInvestmentError } from '../lib/apiErrors.js'
import { parseOrRespond } from '../lib/validation.js'

const targetsSchema = z.object({
  targets: z.array(z.object({
    assetClass: z.string().trim().min(1).max(50),
    targetPercent: z.number().finite().min(0).max(100)
  })).max(20)
})

export async function list(req, res) {
  try {
    return res.status(200).json(await ledger.getAllocationTargets(req.auth))
  } catch (error) {
    return sendInvestmentError(error, res, 'Erro ao buscar alocação ideal.')
  }
}

export async function replace(req, res) {
  const data = parseOrRespond(targetsSchema, req.body, res)
  if (!data) return

  try {
    return res.status(200).json(await ledger.setAllocationTargets(req.auth, data.targets))
  } catch (error) {
    return sendInvestmentError(error, res, 'Erro ao salvar alocação ideal.')
  }
}
