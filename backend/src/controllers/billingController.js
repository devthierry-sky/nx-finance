import { logger } from '../lib/logger.js'
import { z } from 'zod'
import {
  getAllPlans,
  getPlanLimits,
  getLatestSubscription,
  hasEntitlement,
  createSubscription,
  cancelSubscription,
  processWebhook
} from '../services/billingService.js'

const checkoutSchema = z.object({
  plan: z.enum(['basico', 'profissional', 'vitalicio', 'essencial', 'pro', 'familia']),
  provider: z.literal('stripe').default('stripe')
})

export async function getPlans(req, res) {
  return res.status(200).json({ plans: getAllPlans() })
}

export async function getMySubscription(req, res) {
  try {
    const sub = await getLatestSubscription(req.auth)
    return res.status(200).json({ subscription: sub ? {
      plan: sub.plan,
      status: sub.status,
      interval: sub.interval,
      priceCents: sub.priceCents,
      currentPeriodEnd: sub.currentPeriodEnd,
      cancelAtPeriodEnd: sub.cancelAtPeriodEnd
    } : null })
  } catch (error) {
    return res.status(500).json({ error: 'Erro ao buscar assinatura.', code: 'BILLING_ERROR' })
  }
}

export async function getMyLimits(req, res) {
  try {
    const data = await getPlanLimits(req.auth)
    return res.status(200).json(data)
  } catch (error) {
    return res.status(500).json({ error: 'Erro ao buscar limites do plano.', code: 'BILLING_ERROR' })
  }
}

export async function checkEntitlement(req, res) {
  try {
    const { plan } = req.query || {}
    const entitled = await hasEntitlement(req.auth, plan)
    return res.status(200).json({ entitled, plan })
  } catch (error) {
    return res.status(500).json({ error: 'Erro ao verificar entitlement.', code: 'BILLING_ERROR' })
  }
}

export async function createSubscriptionHandler(req, res) {
  const parsed = checkoutSchema.safeParse(req.body)
  if (!parsed.success) {
    return res.status(400).json({ error: 'Plano ou provedor de pagamento inválido.', code: 'INVALID_CHECKOUT_INPUT', details: parsed.error.flatten() })
  }
  try {
    const result = await createSubscription(req.auth, parsed.data)
    return res.status(201).json({
      subscription: result.subscription,
      checkoutUrl: result.checkoutUrl
    })
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({ error: error.message, code: error.code })
    }
    return res.status(500).json({ error: 'Erro ao criar assinatura.', code: 'BILLING_ERROR' })
  }
}

export async function cancelSubscriptionHandler(req, res) {
  try {
    const result = await cancelSubscription(req.auth)
    return res.status(200).json(result)
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({ error: error.message, code: error.code })
    }
    return res.status(500).json({ error: 'Erro ao cancelar assinatura.', code: 'BILLING_ERROR' })
  }
}

export async function webhookHandler(req, res) {
  try {
    const { provider } = req.params || {}
    const result = await processWebhook({
      provider,
      rawBody: req.body,
      signature: req.get('stripe-signature')
    })
    return res.status(200).json({ ok: true, ...result })
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({ error: error.message, code: error.code })
    }
    logger.error({ err: error }, 'Webhook error')
    return res.status(500).json({ error: 'Erro ao processar webhook.', code: 'WEBHOOK_ERROR' })
  }
}
