import {
  getQuote,
  runUserQuoteRefresh,
  getQuoteRefreshStatus,
  syncPriceHistory,
  listPriceHistory,
  refreshBenchmarks,
  listBenchmarks,
  syncDividends
} from '../services/marketData/marketDataService.js'
import { sendInvestmentError } from '../lib/apiErrors.js'

export async function refreshQuotesHandler(req, res) {
  try {
    const result = await runUserQuoteRefresh(req.auth, {
      force: req.body?.force !== false,
      source: 'manual'
    })
    return res.status(200).json(result)
  } catch (error) {
    return sendInvestmentError(error, res, 'Erro ao atualizar cotações.')
  }
}

export async function statusHandler(req, res) {
  return res.status(200).json(getQuoteRefreshStatus())
}

export async function quoteHandler(req, res) {
  try {
    const quote = await getQuote(req.params.ticker, {
      force: req.query.force === 'true'
    })
    return res.status(200).json(quote)
  } catch (error) {
    return sendInvestmentError(error, res, 'Erro ao buscar cotação.')
  }
}

export async function priceHistoryHandler(req, res) {
  try {
    return res.status(200).json(await listPriceHistory(req.auth, req.params.id))
  } catch (error) {
    return sendInvestmentError(error, res, 'Erro ao buscar histórico de preços.')
  }
}

export async function syncPriceHistoryHandler(req, res) {
  try {
    const result = await syncPriceHistory(req.auth, req.params.id, { range: req.body?.range })
    return res.status(200).json(result)
  } catch (error) {
    return sendInvestmentError(error, res, 'Erro ao sincronizar histórico de preços.')
  }
}

export async function benchmarksHandler(req, res) {
  try {
    return res.status(200).json(
      await listBenchmarks({ from: req.query.from, to: req.query.to })
    )
  } catch (error) {
    return sendInvestmentError(error, res, 'Erro ao buscar indicadores.')
  }
}

export async function refreshBenchmarksHandler(req, res) {
  return res.status(403).json({ error: 'Operação reservada ao sistema.', code: 'FORBIDDEN' })
}

export async function syncDividendsHandler(req, res) {
  try {
    const result = await syncDividends(req.auth, req.params.id)
    return res.status(200).json(result)
  } catch (error) {
    return sendInvestmentError(error, res, 'Erro ao sincronizar proventos.')
  }
}
