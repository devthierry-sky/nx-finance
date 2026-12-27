import { Router } from 'express'
import * as controller from '../controllers/billingController.js'
import { requireAuth } from '../middleware/auth.js'
import { createDatabaseRateLimiter } from '../middleware/security.js'

const router = Router()
const checkoutLimiter = createDatabaseRateLimiter({ windowMs: 15 * 60_000, max: 8, namespace: 'billing-checkout' })

// Públicos (planos e entitlement podem ser consultados sem auth, mas entitlement precisa do usuário)
router.get('/plans', controller.getPlans)
router.get('/entitlement', requireAuth, controller.checkEntitlement)

// Autenticados (assinatura e limites do usuário)
router.get('/subscription', requireAuth, controller.getMySubscription)
router.get('/limits', requireAuth, controller.getMyLimits)
router.post('/subscription', checkoutLimiter, requireAuth, controller.createSubscriptionHandler)
router.post('/subscription/cancel', requireAuth, controller.cancelSubscriptionHandler)

export default router
