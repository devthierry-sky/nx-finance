import { Router } from 'express'
import * as marketDataController from '../controllers/marketDataController.js'
import { createRateLimiter } from '../middleware/security.js'
import { requireAuth } from '../middleware/auth.js'

const router = Router()
const costlyRefreshLimiter = () => createRateLimiter({ windowMs: 60_000, max: 5 })

export const quoteRefreshLimiter = costlyRefreshLimiter()
export const priceHistoryRefreshLimiter = costlyRefreshLimiter()
export const benchmarksRefreshLimiter = costlyRefreshLimiter()

// Operações de carteira privada (exigem sessão autenticada).
router.post('/quotes/refresh', quoteRefreshLimiter, requireAuth, marketDataController.refreshQuotesHandler)
router.get('/status', marketDataController.statusHandler)
router.get('/quotes/:ticker', marketDataController.quoteHandler)
router.get('/investments/:id/price-history', requireAuth, marketDataController.priceHistoryHandler)
router.post('/investments/:id/price-history/refresh', priceHistoryRefreshLimiter, requireAuth, marketDataController.syncPriceHistoryHandler)
router.get('/benchmarks', marketDataController.benchmarksHandler)
// Refresh de benchmarks escreve em série global compartilhada: bloqueado para usuário comum
// até existir middleware de papel administrativo dedicado.
router.post('/benchmarks/refresh', benchmarksRefreshLimiter, (req, res) => res.status(403).json({ error: 'Operação reservada ao sistema.', code: 'FORBIDDEN' }))

export default router
