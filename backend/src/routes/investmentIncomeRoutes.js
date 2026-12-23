import { Router } from 'express'
import * as investmentIncomeController from '../controllers/investmentIncomeController.js'

const router = Router()

router.get('/', investmentIncomeController.listAll)

export default router
