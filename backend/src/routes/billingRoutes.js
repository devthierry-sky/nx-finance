import { Router } from 'express'
import * as controller from '../controllers/billingController.js'
import { requireAuth } from '../middleware/auth.js'

const router = Router()

// Públicos (planos e entitlement podem ser consultados sem auth, mas entitlement precisa do usuário)
router.get('/plans', controller.getPlans)
router.get('/entitlement', requireAuth, controller.checkEntitlement)

// Autenticados (assinatura do usuário)
router.get('/subscription', requireAuth, controller.getMySubscription)
router.post('/subscription', requireAuth, controller.createSubscriptionHandler)
router.post('/subscription/cancel', requireAuth, controller.cancelSubscriptionHandler)

// Webhook do provedor de pagamento (público, protegido por assinatura do provedor)
router.post('/webhook/:provider', controller.webhookHandler)

export default router
