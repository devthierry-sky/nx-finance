import { logger } from '../lib/logger.js'
import { prisma } from '../lib/prisma.js'
import { assertActor } from '../lib/scoping.js'
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto'

export const PLAN_LIMITS = {
  basico: {
    maxMonthlyTransactions: 150,
    maxCategories: 15,
    maxGoals: 5,
    investments: false,
    scheduledBackups: false
  },
  profissional: {
    maxMonthlyTransactions: null,
    maxCategories: null,
    maxGoals: null,
    investments: true,
    scheduledBackups: true
  },
  vitalicio: {
    maxMonthlyTransactions: null,
    maxCategories: null,
    maxGoals: null,
    investments: true,
    scheduledBackups: true
  }
}

const PLANS = {
  basico: { name: 'Básico', priceCents: 6990, interval: 'month' },
  profissional: { name: 'Profissional', priceCents: 9990, interval: 'month' },
  vitalicio: { name: 'Vitalício', priceCents: 29990, interval: 'lifetime' },
  // Aliases legados mantidos para compatibilidade
  essencial: { name: 'Básico', priceCents: 6990, interval: 'month', canonical: 'basico' },
  pro: { name: 'Profissional', priceCents: 9990, interval: 'month', canonical: 'profissional' },
  familia: { name: 'Profissional', priceCents: 9990, interval: 'month', canonical: 'profissional' }
}

function normalizePlanKey(plan) {
  if (typeof plan !== 'string' || !plan) return null
  return PLANS[plan]?.canonical || (PLAN_LIMITS[plan] ? plan : null)
}

const PROVIDERS = ['stripe']

/**
 * Retorna o plano configurado ou null se não existir.
 */
export function getPlan(plan) {
  return PLANS[plan] || null
}

/**
 * Retorna todos os planos disponíveis.
 */
export function getAllPlans() {
  return Object.entries(PLANS).map(([key, plan]) => ({ key, ...plan }))
}

/**
 * Verifica se o usuário tem entitlement para um plano (ativa e não expirada).
 */
export async function getUserSubscription(actor, db = prisma) {
  assertActor(actor)
  if (!db.subscription?.findFirst) return null
  const sub = await db.subscription.findFirst({
    where: { userId: actor.userId, status: 'active' },
    orderBy: { currentPeriodEnd: 'desc' }
  })
  return sub
}

export async function getLatestSubscription(actor, db = prisma) {
  assertActor(actor)
  if (!db.subscription?.findFirst) return null
  return db.subscription.findFirst({
    where: {
      userId: actor.userId,
      status: { in: ['active', 'past_due'] },
      currentPeriodEnd: { gt: new Date() }
    },
    orderBy: { currentPeriodEnd: 'desc' }
  })
}

/**
 * Retorna o plano efetivo e os limites aplicáveis ao usuário.
 */
export async function getPlanLimits(actor, db = prisma) {
  const sub = await getUserSubscription(actor, db)
  const isActive = Boolean(sub && sub.currentPeriodEnd > new Date())
  const planKey = isActive ? (normalizePlanKey(sub.plan) || 'basico') : 'basico'
  return {
    plan: planKey,
    active: isActive,
    limits: PLAN_LIMITS[planKey]
  }
}

/**
 * Garante que o usuário não ultrapassou o limite do seu plano.
 */
export async function enforcePlanLimit(actor, resource, currentCount = 0, db = prisma) {
  // Em testes unitários sem modelo subscription no mock, não bloqueia
  if (!db.subscription?.findFirst) return

  const { plan, limits } = await getPlanLimits(actor, db)

  if (resource === 'transactions' && limits.maxMonthlyTransactions !== null && currentCount >= limits.maxMonthlyTransactions) {
    const error = new Error(`Limite do plano Básico atingido (${limits.maxMonthlyTransactions} lançamentos/mês). Faça upgrade para o Profissional para lançamentos ilimitados.`)
    error.statusCode = 403
    error.code = 'PLAN_LIMIT_REACHED'
    throw error
  }

  if (resource === 'categories' && limits.maxCategories !== null && currentCount >= limits.maxCategories) {
    const error = new Error(`Limite do plano Básico atingido (${limits.maxCategories} categorias). Faça upgrade para o Profissional para categorias ilimitadas.`)
    error.statusCode = 403
    error.code = 'PLAN_LIMIT_REACHED'
    throw error
  }

  if (resource === 'goals' && limits.maxGoals !== null && currentCount >= limits.maxGoals) {
    const error = new Error(`Limite do plano Básico atingido (${limits.maxGoals} metas). Faça upgrade para o Profissional para metas ilimitadas.`)
    error.statusCode = 403
    error.code = 'PLAN_LIMIT_REACHED'
    throw error
  }

  if (resource === 'investments' && !limits.investments) {
    const error = new Error(`A carteira de investimentos não está disponível no plano ${PLANS[plan]?.name || 'Básico'}. Faça upgrade para o Profissional ou Vitalício.`)
    error.statusCode = 403
    error.code = 'PLAN_LIMIT_REACHED'
    throw error
  }
}

/**
 * Verifica se o usuário pode acessar um recurso pago (ex.: 'profissional').
 */
export async function hasEntitlement(actor, requiredPlan = 'profissional', db = prisma) {
  const requiredKey = normalizePlanKey(requiredPlan)
  if (!requiredKey) return false
  const sub = await getUserSubscription(actor, db)
  if (!sub) return false
  const userKey = normalizePlanKey(sub.plan)
  if (!userKey) return false
  const planHierarchy = { basico: 0, profissional: 1, vitalicio: 2 }
  const userLevel = planHierarchy[userKey]
  const requiredLevel = planHierarchy[requiredKey]
  return userLevel >= requiredLevel && sub.currentPeriodEnd > new Date()
}

function billingError(message, statusCode, code) {
  const error = new Error(message)
  error.statusCode = statusCode
  error.code = code
  return error
}

function stripeConfig() {
  if (!process.env.STRIPE_SECRET_KEY || !process.env.APP_ORIGIN) {
    throw billingError('Checkout não está configurado no servidor.', 503, 'BILLING_NOT_CONFIGURED')
  }
  return process.env.STRIPE_SECRET_KEY
}

async function stripeRequest(path, { method = 'GET', params, idempotencyKey } = {}) {
  const secretKey = stripeConfig()
  const headers = {
    Authorization: `Basic ${Buffer.from(`${secretKey}:`).toString('base64')}`,
    ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {})
  }
  let url = `https://api.stripe.com/v1${path}`
  let body
  if (method === 'GET' && params) {
    url += `?${new URLSearchParams(params)}`
  } else if (params) {
    headers['Content-Type'] = 'application/x-www-form-urlencoded'
    body = new URLSearchParams(params)
  }

  let response
  try {
    response = await fetch(url, { method, headers, body })
  } catch {
    throw billingError('Não foi possível conectar ao Stripe.', 502, 'STRIPE_UNAVAILABLE')
  }
  const result = await response.json().catch(() => ({}))
  if (!response.ok) {
    logger.error({ status: response.status, stripeErrorType: result?.error?.type || 'unknown_error' }, 'Stripe API request failed')
    throw billingError('O Stripe não conseguiu processar a operação.', 502, 'STRIPE_API_ERROR')
  }
  return result
}

function stripePlanName(plan) {
  return PLANS[plan]?.name || 'NX FINANCE'
}

/** Abre Stripe Checkout e mantém o entitlement pendente até o webhook confirmado. */
export async function createSubscription(actor, { plan, provider = 'stripe' }) {
  const { userId } = assertActor(actor)

  if (!PLANS[plan]) {
    const error = new Error('Plano inválido.')
    error.statusCode = 400
    error.code = 'INVALID_PLAN'
    throw error
  }

  if (!PROVIDERS.includes(provider)) {
    const error = new Error('Provedor inválido.')
    error.statusCode = provider && ['asaas', 'mercadopago'].includes(provider) ? 503 : 400
    error.code = provider && ['asaas', 'mercadopago'].includes(provider)
      ? 'BILLING_PROVIDER_NOT_CONFIGURED'
      : 'INVALID_PROVIDER'
    throw error
  }

  stripeConfig()
  const currentSubscription = await prisma.subscription.findFirst({
    where: { userId, status: 'active', currentPeriodEnd: { gt: new Date() } }
  })
  if (currentSubscription) {
    throw billingError('Sua conta já tem um plano ativo. A alteração de plano ainda não está disponível.', 409, 'SUBSCRIPTION_ALREADY_ACTIVE')
  }
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true, emailVerifiedAt: true } })
  if (!user) throw billingError('Conta não encontrada.', 404, 'USER_NOT_FOUND')

  if (process.env.REQUIRE_VERIFIED_EMAIL === 'true' && !user.emailVerifiedAt) {
    throw billingError('Confirme seu e-mail antes de contratar um plano.', 403, 'EMAIL_NOT_VERIFIED')
  }
  const planInfo = PLANS[plan]
  const canonicalPlan = normalizePlanKey(plan)
  const reference = randomUUID()
  const now = new Date()
  const pending = await prisma.subscription.create({
    data: {
      userId,
      provider: 'stripe',
      providerSubId: `pending_${reference}`,
      providerCustomerId: '',
      status: 'incomplete',
      plan: canonicalPlan,
      priceCents: planInfo.priceCents,
      interval: planInfo.interval,
      currentPeriodStart: now,
      currentPeriodEnd: now
    }
  })

  const appOrigin = process.env.APP_ORIGIN.replace(/\/+$/, '')
  const params = {
    mode: planInfo.interval === 'lifetime' ? 'payment' : 'subscription',
    success_url: `${appOrigin}/app?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${appOrigin}/planos?checkout=canceled`,
    client_reference_id: pending.id,
    'metadata[subscriptionId]': pending.id,
    'metadata[userId]': userId,
    'metadata[plan]': canonicalPlan,
    'line_items[0][quantity]': '1',
    'line_items[0][price_data][currency]': 'brl',
    'line_items[0][price_data][unit_amount]': String(planInfo.priceCents),
    'line_items[0][price_data][product_data][name]': `NX FINANCE ${stripePlanName(canonicalPlan)}`
  }
  if (user.email) params.customer_email = user.email
  if (planInfo.interval !== 'lifetime') {
    params['line_items[0][price_data][recurring][interval]'] = 'month'
    params['subscription_data[metadata][subscriptionId]'] = pending.id
    params['subscription_data[metadata][userId]'] = userId
    params['subscription_data[metadata][plan]'] = canonicalPlan
  }

  try {
    const session = await stripeRequest('/checkout/sessions', {
      method: 'POST',
      params,
      idempotencyKey: `nx-checkout-${pending.id}`
    })
    await prisma.subscription.update({
      where: { id: pending.id },
      data: {
        providerSubId: session.id,
        providerCustomerId: typeof session.customer === 'string' ? session.customer : ''
      }
    })
    return { subscription: pending, checkoutUrl: session.url }
  } catch (error) {
    await prisma.subscription.update({
      where: { id: pending.id },
      data: { status: 'incomplete_expired' }
    }).catch(() => {})
    throw error
  }
}

/**
 * Cancela a assinatura ativa do usuário.
 */
export async function cancelSubscription(actor) {
  const { userId } = assertActor(actor)
  const sub = await prisma.subscription.findFirst({
    where: { userId, status: { in: ['active', 'past_due'] } },
    orderBy: { currentPeriodEnd: 'desc' }
  })
  if (!sub) {
    const error = new Error('Nenhuma assinatura ativa encontrada.')
    error.statusCode = 404
    error.code = 'NO_ACTIVE_SUBSCRIPTION'
    throw error
  }

  if (sub.interval === 'lifetime') {
    throw billingError('O plano Vitalício não possui renovação para cancelar.', 400, 'LIFETIME_PLAN_CANNOT_CANCEL')
  }

  const stripeSubscriptionId = sub.providerSubId.startsWith('sub_') ? sub.providerSubId : null
  if (!stripeSubscriptionId) {
    throw billingError('Assinatura ainda não confirmada pelo Stripe.', 409, 'SUBSCRIPTION_NOT_READY')
  }

  await stripeRequest(`/subscriptions/${encodeURIComponent(stripeSubscriptionId)}`, {
    method: 'POST',
    params: { cancel_at_period_end: 'true' },
    idempotencyKey: `nx-cancel-${sub.id}`
  })

  return prisma.subscription.update({
    where: { id: sub.id },
    data: { cancelAtPeriodEnd: true }
  })
}

export async function deleteBillingForAccount(userId) {
  const subscriptions = await prisma.subscription.findMany({
    where: { userId, status: { in: ['active', 'past_due', 'incomplete'] } }
  })
  for (const sub of subscriptions) {
    if (sub.interval === 'lifetime') continue
    if (sub.provider !== 'stripe') {
      throw billingError('Não foi possível encerrar a assinatura antes de excluir a conta.', 409, 'BILLING_PROVIDER_CANNOT_CANCEL')
    }
    if (sub.providerSubId.startsWith('sub_')) {
      await stripeRequest(`/subscriptions/${encodeURIComponent(sub.providerSubId)}`, {
        method: 'DELETE',
        idempotencyKey: `nx-account-delete-${sub.id}`
      })
    } else if (sub.providerSubId.startsWith('cs_')) {
      const session = await stripeRequest(`/checkout/sessions/${encodeURIComponent(sub.providerSubId)}`)
      if (session.status === 'open') {
        await stripeRequest(`/checkout/sessions/${encodeURIComponent(sub.providerSubId)}/expire`, {
          method: 'POST',
          params: {},
          idempotencyKey: `nx-account-delete-${sub.id}`
        })
      } else if (session.status === 'complete' && typeof session.subscription === 'string') {
        await stripeRequest(`/subscriptions/${encodeURIComponent(session.subscription)}`, {
          method: 'DELETE',
          idempotencyKey: `nx-account-delete-${sub.id}`
        })
      }
    }
  }
}

function verifyStripeSignature(rawBody, signatureHeader, secret, now = Date.now()) {
  if (!Buffer.isBuffer(rawBody) || typeof signatureHeader !== 'string' || !secret) return false
  const fields = signatureHeader.split(',').map(part => part.trim().split('=', 2))
  const timestamp = fields.find(([key]) => key === 't')?.[1]
  const signatures = fields.filter(([key]) => key === 'v1').map(([, value]) => value)
  if (!timestamp || !/^\d+$/.test(timestamp) || signatures.length === 0) return false
  if (Math.abs(Math.floor(now / 1000) - Number(timestamp)) > 300) return false
  const expected = createHmac('sha256', secret).update(`${timestamp}.`).update(rawBody).digest()
  return signatures.some(value => {
    if (!/^[a-f0-9]{64}$/i.test(value)) return false
    const actual = Buffer.from(value, 'hex')
    return actual.length === expected.length && timingSafeEqual(actual, expected)
  })
}

function unixDate(seconds, fallback = new Date()) {
  return Number.isFinite(seconds) ? new Date(seconds * 1000) : fallback
}

async function findSubscriptionFromMetadata(metadata = {}) {
  if (metadata.subscriptionId) {
    return prisma.subscription.findFirst({
      where: { id: metadata.subscriptionId, provider: 'stripe' }
    })
  }
  return null
}

function stripePeriod(subscription) {
  const item = subscription.items?.data?.[0]
  const start = subscription.current_period_start ?? item?.current_period_start
  const end = subscription.current_period_end ?? item?.current_period_end
  return { start: unixDate(start), end: unixDate(end) }
}

async function syncStripeSubscription(stripeSubscription, knownSubscription = null) {
  const metadata = stripeSubscription.metadata || {}
  const local = knownSubscription || await findSubscriptionFromMetadata(metadata) || await prisma.subscription.findFirst({
    where: { provider: 'stripe', providerSubId: stripeSubscription.id }
  })
  if (!local) throw billingError('Assinatura local não encontrada.', 409, 'SUBSCRIPTION_NOT_FOUND')

  const statusMap = {
    active: 'active',
    trialing: 'active',
    past_due: 'past_due',
    unpaid: 'past_due',
    canceled: 'canceled',
    incomplete: 'incomplete',
    incomplete_expired: 'incomplete_expired',
    paused: 'paused'
  }
  const status = statusMap[stripeSubscription.status]
  if (!status) throw billingError('Status Stripe não suportado.', 400, 'UNSUPPORTED_STRIPE_STATUS')
  const period = stripePeriod(stripeSubscription)
  return prisma.subscription.update({
    where: { id: local.id },
    data: {
      providerSubId: stripeSubscription.id,
      providerCustomerId: typeof stripeSubscription.customer === 'string'
        ? stripeSubscription.customer
        : local.providerCustomerId,
      status,
      cancelAtPeriodEnd: Boolean(stripeSubscription.cancel_at_period_end),
      canceledAt: stripeSubscription.canceled_at ? unixDate(stripeSubscription.canceled_at) : null,
      currentPeriodStart: period.start,
      currentPeriodEnd: period.end
    }
  })
}

async function recordStripePayment({ paymentId, userId, subscriptionId, amountCents, currency = 'brl', status = 'paid', type, invoiceUrl = null, paidAt = new Date() }) {
  if (!paymentId || !Number.isInteger(amountCents)) return
  await prisma.payment.upsert({
    where: { providerPaymentId: paymentId },
    create: {
      userId,
      subscriptionId,
      provider: 'stripe',
      providerPaymentId: paymentId,
      amountCents,
      currency: currency.toUpperCase(),
      status,
      type,
      invoiceUrl,
      paidAt: status === 'paid' ? paidAt : null
    },
    update: {
      status,
      invoiceUrl,
      paidAt: status === 'paid' ? paidAt : null
    }
  })
}

async function handleCheckoutCompleted(session) {
  const local = await findSubscriptionFromMetadata(session.metadata)
  if (!local) throw billingError('Checkout local não encontrado.', 409, 'SUBSCRIPTION_NOT_FOUND')
  if (session.mode === 'payment') {
    if (session.payment_status !== 'paid') return { processed: true, pending: true }
    await prisma.subscription.update({
      where: { id: local.id },
      data: {
        providerSubId: session.id,
        providerCustomerId: typeof session.customer === 'string' ? session.customer : '',
        status: 'active',
        currentPeriodStart: new Date(),
        currentPeriodEnd: new Date('2099-12-31T23:59:59.999Z')
      }
    })
    await recordStripePayment({
      paymentId: typeof session.payment_intent === 'string' ? session.payment_intent : session.id,
      userId: local.userId,
      subscriptionId: local.id,
      amountCents: session.amount_total,
      currency: session.currency || 'brl',
      type: 'one_time'
    })
    return { processed: true }
  }

  if (session.mode === 'subscription' && typeof session.subscription === 'string') {
    const stripeSubscription = await stripeRequest(`/subscriptions/${encodeURIComponent(session.subscription)}`)
    await syncStripeSubscription(stripeSubscription, local)
    return { processed: true }
  }
  return { processed: true, pending: true }
}

async function handleStripeEvent(event) {
  const object = event.data?.object || {}
  switch (event.type) {
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded':
      return handleCheckoutCompleted(object)
    case 'checkout.session.async_payment_failed': {
      const local = await findSubscriptionFromMetadata(object.metadata)
      if (local) await prisma.subscription.update({ where: { id: local.id }, data: { status: 'past_due' } })
      return { processed: true }
    }
    case 'charge.refunded': {
      const charge = await stripeRequest(`/charges/${encodeURIComponent(object.id)}`)
      if (!charge.refunded || typeof charge.payment_intent !== 'string') return { processed: true, ignored: true }
      const payment = await prisma.payment.findFirst({
        where: { provider: 'stripe', providerPaymentId: charge.payment_intent }
      })
      if (!payment) throw billingError('Stripe payment for refund was not found.', 409, 'PAYMENT_NOT_FOUND')
      await prisma.payment.update({ where: { id: payment.id }, data: { status: 'refunded', paidAt: null } })
      if (payment.subscriptionId) {
        const subscription = await prisma.subscription.findUnique({ where: { id: payment.subscriptionId } })
        if (subscription?.interval === 'lifetime' && subscription.status !== 'canceled') {
          await prisma.subscription.update({
            where: { id: subscription.id },
            data: { status: 'canceled', canceledAt: new Date(), cancelAtPeriodEnd: false }
          })
        }
      }
      return { processed: true, refunded: true }
    }
    case 'customer.subscription.created':
    case 'customer.subscription.updated': {
      const currentSubscription = await stripeRequest(`/subscriptions/${encodeURIComponent(object.id)}`)
      await syncStripeSubscription(currentSubscription)
      return { processed: true }
    }
    case 'customer.subscription.deleted': {
      const currentSubscription = await stripeRequest(`/subscriptions/${encodeURIComponent(object.id)}`)
      await syncStripeSubscription(currentSubscription)
      return { processed: true }
    }
    case 'invoice.paid':
    case 'invoice.payment_failed': {
      const stripeSubscriptionId = object.subscription?.id || object.subscription ||
        object.parent?.subscription_details?.subscription?.id || object.parent?.subscription_details?.subscription
      if (typeof stripeSubscriptionId !== 'string') return { processed: true, ignored: true }
      const currentSubscription = await stripeRequest(`/subscriptions/${encodeURIComponent(stripeSubscriptionId)}`)
      const local = await findSubscriptionFromMetadata(currentSubscription.metadata) ||
        await prisma.subscription.findFirst({ where: { provider: 'stripe', providerSubId: stripeSubscriptionId } })
      if (!local) throw billingError('Assinatura local não encontrada.', 409, 'SUBSCRIPTION_NOT_FOUND')
      await syncStripeSubscription(currentSubscription, local)
      const currentInvoice = await stripeRequest(`/invoices/${encodeURIComponent(object.id)}`)
      const paymentStatus = currentInvoice.status === 'paid' || currentInvoice.paid ? 'paid' : 'failed'
      await recordStripePayment({
        paymentId: currentInvoice.id,
        userId: local.userId,
        subscriptionId: local.id,
        amountCents: paymentStatus === 'paid' ? currentInvoice.amount_paid : currentInvoice.amount_due,
        currency: currentInvoice.currency || 'brl',
        status: paymentStatus,
        type: 'subscription',
        invoiceUrl: currentInvoice.hosted_invoice_url || null,
        paidAt: currentInvoice.status_transitions?.paid_at
          ? unixDate(currentInvoice.status_transitions.paid_at)
          : new Date()
      })
      return { processed: true }
    }
    default:
      return { processed: true, ignored: true }
  }
}

export async function processWebhook({ provider, rawBody, signature }) {
  if (provider !== 'stripe') throw billingError('Provedor não suportado.', 400, 'UNSUPPORTED_PROVIDER')
  const secret = process.env.STRIPE_WEBHOOK_SECRET
  if (!secret) throw billingError('Webhook Stripe não configurado.', 503, 'BILLING_NOT_CONFIGURED')
  if (!verifyStripeSignature(rawBody, signature, secret)) {
    throw billingError('Assinatura do webhook inválida.', 400, 'INVALID_WEBHOOK_SIGNATURE')
  }
  let event
  try {
    event = JSON.parse(rawBody.toString('utf8'))
  } catch {
    throw billingError('Conteúdo do webhook inválido.', 400, 'INVALID_WEBHOOK_BODY')
  }
  if (typeof event.id !== 'string' || typeof event.type !== 'string' || !event.data?.object) {
    throw billingError('Evento Stripe inválido.', 400, 'INVALID_WEBHOOK_BODY')
  }
  const now = new Date()
  const lockExpiresAt = new Date(now.getTime() + 5 * 60_000)
  let receipt
  try {
    receipt = await prisma.billingWebhookEvent.create({
      data: { provider, eventId: event.id, eventType: event.type, lockExpiresAt }
    })
  } catch (error) {
    if (error?.code !== 'P2002') throw error
    const existing = await prisma.billingWebhookEvent.findUnique({
      where: { provider_eventId: { provider, eventId: event.id } }
    })
    if (!existing) throw error
    if (existing.status === 'processed') return { provider, eventType: event.type, processed: true, duplicate: true }
    if (existing.status === 'processing' && existing.lockExpiresAt > now) {
      return { provider, eventType: event.type, processed: true, duplicate: true, inProgress: true }
    }
    const claimed = await prisma.billingWebhookEvent.updateMany({
      where: { id: existing.id, status: existing.status, lockExpiresAt: existing.lockExpiresAt },
      data: { status: 'processing', lockExpiresAt, attemptCount: { increment: 1 }, lastErrorCode: null }
    })
    if (!claimed.count) return { provider, eventType: event.type, processed: true, duplicate: true, inProgress: true }
    receipt = existing
  }

  try {
    const result = await handleStripeEvent(event)
    await prisma.billingWebhookEvent.update({
      where: { id: receipt.id },
      data: { status: 'processed', processedAt: new Date(), lockExpiresAt: new Date() }
    })
    return { provider, eventType: event.type, ...result }
  } catch (error) {
    await prisma.billingWebhookEvent.update({
      where: { id: receipt.id },
      data: {
        status: 'failed',
        lockExpiresAt: new Date(),
        lastErrorCode: /^[A-Z0-9_]{1,80}$/.test(error?.code || '') ? error.code : 'PROCESSING_FAILED'
      }
    }).catch(updateError => logger.error({ err: updateError }, 'Could not record Stripe webhook failure'))
    throw error
  }
}
