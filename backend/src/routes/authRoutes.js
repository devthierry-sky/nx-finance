import { Router } from 'express'
import { optionalAuth, requireAuth, requireCsrfProtection } from '../middleware/auth.js'
import { createDatabaseRateLimiter } from '../middleware/security.js'
import * as controller from '../controllers/authController.js'
const router = Router()
const passwordAuthLimiter = createDatabaseRateLimiter({ windowMs: 15 * 60_000, max: 12, namespace: 'auth-sensitive' })
const passwordLoginIpLimiter = createDatabaseRateLimiter({ windowMs: 15 * 60_000, max: 60, namespace: 'auth-password-ip' })
router.get('/session', optionalAuth, controller.session)
router.post('/tutorial-seen', requireAuth, controller.markTutorialSeenHandler)
router.get('/sessions', requireAuth, controller.sessions)
router.delete('/sessions', requireAuth, controller.revokeAllSessions)
router.delete('/sessions/:id', requireAuth, controller.revokeOtherSession)
router.post('/totp/challenge', passwordAuthLimiter, requireCsrfProtection, controller.totpChallenge)
router.post('/totp/setup', requireAuth, controller.startTotp)
router.post('/totp/confirm', passwordAuthLimiter, requireAuth, controller.confirmTotp)
router.post('/totp/disable', passwordAuthLimiter, requireAuth, controller.disableTotpHandler)
router.get('/providers', controller.providers)
router.post('/logout', optionalAuth, requireCsrfProtection, controller.logout)
router.post('/register', passwordAuthLimiter, requireCsrfProtection, controller.register)
router.post('/password', passwordLoginIpLimiter, requireCsrfProtection, controller.passwordLogin)
router.post('/verification/request', passwordAuthLimiter, requireCsrfProtection, controller.requestEmailVerification)
router.post('/verification/confirm', passwordAuthLimiter, requireCsrfProtection, controller.confirmEmail)
router.post('/password/reset/request', passwordAuthLimiter, requireCsrfProtection, controller.requestPasswordResetHandler)
router.post('/password/reset', passwordAuthLimiter, requireCsrfProtection, controller.resetPasswordHandler)
router.delete('/account', passwordAuthLimiter, requireAuth, controller.deleteAccountHandler)
router.get('/login', controller.login)
router.get('/callback', controller.callback)
router.get('/logout-url', controller.logoutUrl)
export default router
