import { getPortfolio, getInvestmentOverview, getMonthlyInvestmentTotals } from '../services/investmentPortfolioService.js'
import { sendInvestmentError } from '../lib/apiErrors.js'

export async function portfolio(req, res) {
  try {
    const result = await getPortfolio(req.auth)
    return res.status(200).json(result)
  } catch (error) {
    return sendInvestmentError(error, res, 'Erro ao consolidar a carteira.')
  }
}

export async function overview(req, res) {
  try {
    const result = await getInvestmentOverview(req.auth)
    return res.status(200).json(result)
  } catch (error) {
    return sendInvestmentError(error, res, 'Erro ao consolidar a carteira.')
  }
}

export async function monthlyContributions(req, res) {
  try {
    const totals = await getMonthlyInvestmentTotals(req.auth)
    return res.status(200).json({ totals })
  } catch (error) {
    return sendInvestmentError(error, res, 'Erro ao calcular investimentos do mês.')
  }
}
