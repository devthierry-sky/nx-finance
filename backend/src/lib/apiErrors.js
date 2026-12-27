import { logger } from './logger.js'
import { InvestmentPositionError } from '../services/investmentPortfolioService.js'
import { MarketDataError } from '../services/marketData/brapiProvider.js'

export function sendInvestmentError(error, res, fallback = 'Erro ao processar a operação.') {
  if (error instanceof InvestmentPositionError) {
    return res.status(400).json({ error: error.message, code: error.code })
  }

  if (error instanceof MarketDataError) {
    return res.status(error.status ?? 502).json({
      error: error.message,
      code: error.code
    })
  }

  if (error.code === 'P2025') {
    return res.status(404).json({ error: 'Registro não encontrado.' })
  }

  if (error.code === 'P2002') {
    return res.status(409).json({ error: 'Registro duplicado.' })
  }

  if (error.code === 'P2003') {
    return res.status(400).json({ error: 'Referência inexistente.' })
  }

  if (error.code === 'P2034') {
    return res.status(409).json({ error: 'Conflito ao processar. Tente novamente.' })
  }

  logger.error({ err: error })
  return res.status(500).json({ error: fallback })
}
