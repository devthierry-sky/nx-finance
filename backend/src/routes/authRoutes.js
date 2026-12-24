import { Router } from 'express'
import { optionalAuth, requireCsrfProtection } from '../middleware/auth.js'
import * as controller from '../controllers/authController.js'
const router = Router()
router.get('/session', optionalAuth, controller.session)
router.post('/logout', optionalAuth, requireCsrfProtection, controller.logout)
router.get('/login', controller.login)
router.get('/callback', controller.callback)
router.get('/logout-url', controller.logoutUrl)
export default router
