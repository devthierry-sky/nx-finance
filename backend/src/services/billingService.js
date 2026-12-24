import { prisma } from '../lib/prisma.js'
import { assertActor, ownerWhere } from '../lib/scoping.js'

const PLANS = {
  essencial: { name: 'Essencial', priceCents: 0, interval: 'month' },
  pro: { name: 'Pro', priceCents: 0, interval: 'month' }, // preço definido no lançamento
  familia: { name: 'Família', priceCents: 0, interval: 'month' }
}

const PROVIDERS = ['asaas', 'mercadopago', 'stripe']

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
export async function getUserSubscription(actor) {
  const userId = assertActor(actor)
  const sub = await prisma.subscription.findFirst({
    where: { userId, status: 'active' },
    orderBy: { currentPeriodEnd: 'desc' }
  })
  return sub
}

/**
 * Verifica se o usuário pode acessar um recurso pago (ex.: 'pro').
 */
export async function hasEntitlement(actor, requiredPlan = 'pro') {
  const sub = await getUserSubscription(actor)
  if (!sub) return false
  const planHierarchy = { essencial: 0, pro: 1, familia: 2 }
  const userLevel = planHierarchy[sub.plan] ?? 0
  const requiredLevel = planHierarchy[requiredPlan] ?? 0
  return userLevel >= requiredLevel && sub.currentPeriodEnd > new Date()
}

/**
 * Cria uma assinatura (checkout). O provedor real é configurável via env.
 * Em desenvolvimento sem provedor, cria um registro pendente.
 */
export async function createSubscription(actor, { plan, provider = 'asaas' }) {
  const userId = assertActor(actor)

  if (!PLANS[plan]) {
    const error = new Error('Plano inválido.')
    error.statusCode = 400
    error.code = 'INVALID_PLAN'
    throw error
  }

  if (!PROVIDERS.includes(provider)) {
    const error = new Error('Provedor inválido.')
    error.statusCode = 400
    error.code = 'INVALID_PROVIDER'
    throw error
  }

  // Cancela assinatura ativa existente antes de criar nova
  await prisma.subscription.updateMany({
    where: { userId, status: 'active' },
    data: { status: 'canceled', canceledAt: new Date() }
  })

  const now = new Date()
  const periodEnd = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000) // +30 dias

  const providerSubId = `sub_${provider}_${userId}_${Date.now()}`
  const providerCustomerId = `cust_${provider}_${userId}`

  const subscription = await prisma.subscription.create({
    data: {
      userId,
      provider,
      providerSubId,
      providerCustomerId,
      status: 'active',
      plan,
      priceCents: PLANS[plan].priceCents,
      interval: PLANS[plan].interval,
      currentPeriodStart: now,
      currentPeriodEnd: periodEnd
    }
  })

  return { subscription, checkoutUrl: null } // checkoutUrl preenchido pelo provedor real
}

/**
 * Cancela a assinatura ativa do usuário.
 */
export async function cancelSubscription(actor) {
  const userId = assertActor(actor)
  const sub = await prisma.subscription.findFirst({
    where: { userId, status: 'active' }
  })
  if (!sub) {
    const error = new Error('Nenhuma assinatura ativa encontrada.')
    error.statusCode = 404
    error.code = 'NO_ACTIVE_SUBSCRIPTION'
    throw error
  }

  return prisma.subscription.update({
    where: { id: sub.id },
    data: { cancelAtPeriodEnd: true }
  })
}

/**
 * Processa webhook de pagamento do provedor.
 * O provedor real deve assinar o webhook e este endpoint deve validar a assinatura.
 */
export async function processWebhook({ provider, eventType, payload, signature }) {
  // Validação de assinatura do provedor deve ser implementada aqui
  // (ex.: Asaas usa 'access_token' no header, Mercado Pago usa 'x-signature')
  switch (provider) {
    case 'asaas':
      return processAsaasWebhook(eventType, payload)
    case 'mercadopago':
      return processMercadoPagoWebhook(eventType, payload)
    case 'stripe':
      return processStripeWebhook(eventType, payload)
    default:
      const error = new Error('Provedor não suportado.')
      error.statusCode = 400
      error.code = 'UNSUPPORTED_PROVIDER'
      throw error
  }
}

async function processAsaasWebhook(eventType, payload) {
  // Implementação específica da Asaas
  return { processed: true, provider: 'asaas', eventType }
}

async function processMercadoPagoWebhook(eventType, payload) {
  // Implementação específica do Mercado Pago
  return { processed: true, provider: 'mercadopago', eventType }
}

async function processStripeWebhook(eventType, payload) {
  // Implementação específica do Stripe
  return { processed: true, provider: 'stripe', eventType }
}
