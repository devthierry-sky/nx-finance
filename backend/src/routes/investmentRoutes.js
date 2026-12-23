import { Router } from 'express'

import {
  listInvestments,
  showInvestment,
  storeInvestment,
  editInvestment,
  removeInvestment
} from '../controllers/investmentController.js'
import * as portfolioController from '../controllers/investmentPortfolioController.js'
import * as transactionController from '../controllers/investmentTransactionController.js'
import * as incomeController from '../controllers/investmentIncomeController.js'
import { priceHistoryHandler } from '../controllers/marketDataController.js'

const router = Router()

// Rotas específicas antes de /:id.
router.get('/portfolio', portfolioController.portfolio)
router.get('/overview', portfolioController.overview)
router.get('/monthly-contributions', portfolioController.monthlyContributions)
router.get('/transactions', transactionController.listAll)

router.get('/:id/transactions', transactionController.listByInvestment)
router.post('/:id/transactions', transactionController.create)
router.put('/:id/transactions/:transactionId', transactionController.update)
router.delete('/:id/transactions/:transactionId', transactionController.remove)

router.get('/:id/incomes', incomeController.listByInvestment)
router.post('/:id/incomes', incomeController.create)
router.post('/:id/incomes/sync', incomeController.sync)
router.put('/:id/incomes/:incomeId', incomeController.update)
router.delete('/:id/incomes/:incomeId', incomeController.remove)

router.get('/:id/prices', priceHistoryHandler)

router.get('/', listInvestments)
router.get('/:id', showInvestment)
router.post('/', storeInvestment)
router.put('/:id', editInvestment)
router.delete('/:id', removeInvestment)

export default router
