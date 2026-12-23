import { Router } from 'express'
import * as marketDataController from '../controllers/marketDataController.js'

const router = Router()

router.post('/quotes/refresh', marketDataController.refreshQuotesHandler)
router.get('/status', marketDataController.statusHandler)
router.get('/quotes/:ticker', marketDataController.quoteHandler)
router.get('/investments/:id/price-history', marketDataController.priceHistoryHandler)
router.post('/investments/:id/price-history/refresh', marketDataController.syncPriceHistoryHandler)
router.get('/benchmarks', marketDataController.benchmarksHandler)
router.post('/benchmarks/refresh', marketDataController.refreshBenchmarksHandler)

export default router
