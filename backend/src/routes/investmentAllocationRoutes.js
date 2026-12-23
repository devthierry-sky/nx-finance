import { Router } from 'express'
import * as investmentAllocationController from '../controllers/investmentAllocationController.js'

const router = Router()

router.get('/', investmentAllocationController.list)
router.put('/', investmentAllocationController.replace)

export default router
