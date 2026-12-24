import { Router } from 'express'
import * as controller from '../controllers/waitlistController.js'

const router = Router()

router.post('/', controller.waitlistLimiter, controller.waitlistHandler)

export default router
