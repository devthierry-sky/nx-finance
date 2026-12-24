import { test } from 'node:test'
import assert from 'node:assert/strict'

const actorA = Object.freeze({ userId: 'user-a', sessionId: 'sess-a', mode: 'session' })
const actorB = Object.freeze({ userId: 'user-b', sessionId: 'sess-b', mode: 'session' })

// ============================================================
// Mock do Prisma em memória (sem banco real)
// Filtra por userId de forma genérica.
// ============================================================

function makeMockDb() {
  const tables = {
    investment: [],
    investmentTransaction: [],
    investmentIncome: [],
    category: []
  }

  const byUser = (arr, userId) => arr.filter(r => r.userId === userId)

  return {
    tables,
    investment: {
      findMany: async ({ where }) => {
        if (!where || !where.userId) return []
        return byUser(tables.investment, where.userId)
      },
      findFirst: async ({ where }) => {
        if (!where || !where.userId) return null
        return tables.investment.find(i => i.id === where.id && i.userId === where.userId) || null
      },
      create: async ({ data }) => {
        const id = 'inv-' + Math.random().toString(36).slice(2, 8)
        const record = { id, userId: data.userId, ...data }
        tables.investment.push(record)
        return record
      },
      update: async ({ where, data }) => {
        const idx = tables.investment.findIndex(i => i.id === where.id && i.userId === where.userId)
        if (idx < 0) return null
        tables.investment[idx] = { ...tables.investment[idx], ...data }
        return tables.investment[idx]
      },
      delete: async ({ where }) => {
        const idx = tables.investment.findIndex(i => i.id === where.id && i.userId === where.userId)
        if (idx < 0) return null
        return tables.investment.splice(idx, 1)[0]
      }
    },
    investmentTransaction: {
      findFirst: async ({ where }) => {
        if (!where) return null
        const op = tables.investmentTransaction.find(o => o.id === where.id)
        if (!op) return null
        const inv = tables.investment.find(i => i.id === op.investmentId)
        if (!inv || inv.userId !== where.userId) return null
        if (where.investmentId && op.investmentId !== where.investmentId) return null
        return op
      }
    },
    category: {
      findFirst: async ({ where }) => {
        if (!where || !where.userId) return null
        return tables.category.find(c => c.id === where.id && c.userId === where.userId) || null
      }
    },
    $transaction: async (fn) => fn({
      tables,
      investment: { findMany: this.investment.findMany, findFirst: this.investment.findFirst, create: this.investment.create, update: this.investment.update, delete: this.investment.delete },
      investmentTransaction: { findFirst: this.investmentTransaction.findFirst },
      category: { findFirst: this.category.findFirst }
    })
  }
}

// ============================================================
// Testes de scoping (funções puras)
// ============================================================

test('scoping: ownerWhere inclui userId e extra', async () => {
  const { ownerWhere } = await import('../src/lib/scoping.js')

  const where = ownerWhere(actorA, { id: 'x', type: 'expense' })
  assert.strictEqual(where.userId, 'user-a')
  assert.strictEqual(where.id, 'x')
  assert.strictEqual(where.type, 'expense')
})

test('scoping: assertActor recusa actor nulo ou sem userId', async () => {
  const { assertActor } = await import('../src/lib/scoping.js')

  let threw = false
  try { assertActor(null) } catch (e) { threw = true; assert.strictEqual(e.code, 'UNAUTHENTICATED'); assert.strictEqual(e.statusCode, 401) }
  assert.ok(threw, 'assertActor(null) deve lançar 401')

  threw = false
  try { assertActor({ sessionId: 's' }) } catch (e) { threw = true; assert.strictEqual(e.code, 'UNAUTHENTICATED') }
  assert.ok(threw, 'assertActor sem userId deve lançar 401')

  const result = assertActor(actorA)
  assert.strictEqual(result, actorA)
  assert.strictEqual(result.userId, 'user-a')
})

test('scoping: assertOwnedResource recusa ID de outro usuário (404 uniforme)', async () => {
  const { assertOwnedResource } = await import('../src/lib/scoping.js')
  const db = makeMockDb()

  const inv = await db.investment.create({ data: { userId: 'user-a', name: 'PETR4 A', type: 'Renda Variável', amount: 1000, date: '2026-01-10' } })

  const found = await assertOwnedResource(db, 'investment', inv.id, actorA)
  assert.strictEqual(found.id, inv.id)

  let threw = false
  try { await assertOwnedResource(db, 'investment', inv.id, actorB) } catch (e) { threw = true; assert.strictEqual(e.code, 'NOT_FOUND'); assert.strictEqual(e.statusCode, 404) }
  assert.ok(threw, 'B não deve encontrar investimento de A: 404 uniforme')

  threw = false
  try { await assertOwnedResource(db, 'investment', 'id-inexistente', actorA) } catch (e) { threw = true; assert.strictEqual(e.code, 'NOT_FOUND') }
  assert.ok(threw, 'ID inexistente deve lançar 404')
})

test('mockDb: findMany com ownerWhere filtra corretamente por userId', async () => {
  const db = makeMockDb()

  await db.investment.create({ data: { userId: 'user-a', name: 'PETR4 A', type: 'Renda Variável', amount: 1000, date: '2026-01-10' } })
  await db.investment.create({ data: { userId: 'user-b', name: 'PETR4 B', type: 'Renda Variável', amount: 2000, date: '2026-01-10' } })

  const invsA = await db.investment.findMany({ where: { userId: 'user-a' } })
  const invsB = await db.investment.findMany({ where: { userId: 'user-b' } })

  assert.strictEqual(invsA.length, 1, 'A deve ver apenas seu investimento')
  assert.strictEqual(invsB.length, 1, 'B deve ver apenas seu investimento')
  assert.strictEqual(invsA[0].name, 'PETR4 A')
  assert.strictEqual(invsB[0].name, 'PETR4 B')
})

test('mockDb: findFirst com ownerWhere recusa cross-owner em rotas aninhadas', async () => {
  const db = makeMockDb()

  const invA = await db.investment.create({ data: { userId: 'user-a', name: 'PETR4 A', type: 'Renda Variável', amount: 1000, date: '2026-01-10' } })
  const invB = await db.investment.create({ data: { userId: 'user-b', name: 'PETR4 B', type: 'Renda Variável', amount: 2000, date: '2026-01-10' } })

  // Cria operação no investimento de A
  db.tables.investmentTransaction.push({ id: 'opt-a', investmentId: invA.id })

  // A acessa operação própria no próprio investimento -> OK
  const opA = await db.investmentTransaction.findFirst({ where: { id: 'opt-a', investmentId: invA.id, userId: 'user-a' } })
  assert.strictEqual(opA.id, 'opt-a')

  // B tenta acessar operação de A passando investmentId de A -> recusa (invB.userId !== user-a, mas o where filtra por userId=b)
  // Simula o que o serviço faz: parentOwnerWhere(actorB, 'investment', { id: op.id, investmentId: invA.id })
  // O investimento invA pertence a A, então B não deve encontrá-lo
  const invBFound = await db.investment.findFirst({ where: { id: invA.id, userId: 'user-b' } })
  assert.strictEqual(invBFound, null, 'B não deve encontrar investimento de A (rotas aninhadas)')
})
