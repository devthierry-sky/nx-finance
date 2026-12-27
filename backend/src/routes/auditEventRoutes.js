import { Router } from 'express'
import { getMine } from '../controllers/auditEventController.js'

const router = Router()
router.get('/', getMine)
export default router
