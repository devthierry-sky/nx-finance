import { prisma } from '../src/lib/prisma.js'

export const testActor = Object.freeze({ userId: process.env.TEST_USER_ID || 'monevo-integration-test-user' })

// Valida que o DATABASE_URL aponta para um banco de teste antes de permitir
// qualquer mutação. Falha fechado (lança erro) quando não há prova de que o
// alvo é um banco de teste (_test) ou que a mutação foi explicitamente autorizada.
// Não é chamado no carregamento do módulo: importar helpers.js em um teste
// unitário isolado não deve quebrar antes da guarda ser testada.
export function assertSafeTestDatabase(env = process.env) {
  const databaseUrl = env.DATABASE_URL
  if (!databaseUrl) {
    throw new Error('DATABASE_URL não definida: recuso-me a conectar ao banco de teste sem URL explícita (fail-closed).')
  }
  let parsed
  try {
    parsed = new URL(databaseUrl)
  } catch {
    throw new Error(`DATABASE_URL malformada: "${databaseUrl}". Não é possível determinar o banco de destino (fail-closed).`)
  }
  const dbName = (parsed.pathname || '').replace(/^\//, '')
  const allowMutation = env.ALLOW_TEST_DB_MUTATION === '1'
  if (!allowMutation && !dbName.endsWith('_test')) {
    throw new Error(`DATABASE_URL aponta para o banco "${dbName || '(vazio)'}" que não termina em _test e ALLOW_TEST_DB_MUTATION não é '1'. Bloqueado fail-closed para evitar gravação no banco de produção.`)
  }
  return true
}

export function unique(prefix) {
  return `${prefix}-${crypto.randomUUID()}`
}

export async function ensureTestActor() {
  assertSafeTestDatabase()
  const user = await prisma.user.upsert({
    where: { id: testActor.userId },
    update: {},
    create: { id: testActor.userId }
  })
  // O ator de teste precisa de plano com acesso total: sem assinatura ativa o
  // billingService trata o usuário como plano Básico e bloqueia investimentos
  // (e os limites de categorias/metas/transações podem interferir nos testes).
  await prisma.subscription.upsert({
    where: { providerSubId: `test-vitalicio-${testActor.userId}` },
    update: {},
    create: {
      userId: testActor.userId,
      provider: 'asaas',
      providerSubId: `test-vitalicio-${testActor.userId}`,
      providerCustomerId: 'test-customer',
      status: 'active',
      plan: 'vitalicio',
      priceCents: 29990,
      interval: 'lifetime',
      currentPeriodStart: new Date('2026-01-01T00:00:00.000Z'),
      currentPeriodEnd: new Date('2099-12-31T00:00:00.000Z')
    }
  })
  return user
}

export function prepareIntegrationTest() {
  assertSafeTestDatabase()
  return ensureTestActor()
}

// Remove apenas registros criados pelo próprio teste (escopo por categoria).
export async function cleanupCategory(categoryId) {
  if (!categoryId) return
  assertSafeTestDatabase()
  await prisma.transaction.deleteMany({ where: { userId: testActor.userId, categoryId } })
  await prisma.budget.deleteMany({ where: { userId: testActor.userId, categoryId } })
  await prisma.goal.deleteMany({ where: { userId: testActor.userId, categoryId } })
  await prisma.recurringBill.deleteMany({ where: { userId: testActor.userId, categoryId } })
  await prisma.category.deleteMany({ where: { id: categoryId, userId: testActor.userId } })
}

export async function cleanupRecurringBill(billId) {
  if (!billId) return
  assertSafeTestDatabase()
  await prisma.transaction.deleteMany({ where: { userId: testActor.userId, recurringBillId: billId } })
  await prisma.recurringBill.deleteMany({ where: { id: billId, userId: testActor.userId } })
}

export async function cleanupInvestment(investmentId) {
  if (!investmentId) return
  assertSafeTestDatabase()
  await prisma.transaction.deleteMany({ where: { userId: testActor.userId, investmentId } })
  await prisma.investment.deleteMany({ where: { id: investmentId, userId: testActor.userId } })
}
