import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as service from '../src/services/budgetService.js'
const a = { userId: 'user-a' }, b = { userId: 'user-b' }
function db(seed = {}) {
  const calls = [], rows = { budget: [...(seed.budget ?? [])], category: [...(seed.category ?? [])] }
  const matches = (row, where) => Object.entries(where).every(([k, v]) => k === 'id' && v && typeof v === 'object' ? row.id !== v.not : row[k] === v)
  const mock = { calls, rows }
  for (const model of ['budget', 'category']) mock[model] = {
    async findMany(args) { calls.push([model, 'findMany', args]); return rows[model].filter(x => matches(x, args.where)) },
    async findFirst(args) { calls.push([model, 'findFirst', args]); return rows[model].find(x => matches(x, args.where)) ?? null },
    async create(args) { calls.push([model, 'create', args]); const item = { id: 'new', ...args.data }; rows[model].push(item); return item },
    async update(args) { calls.push([model, 'update', args]); const item = rows[model].find(x => matches(x, args.where)); if (!item) { const e = new Error('missing'); e.code = 'P2025'; throw e } Object.assign(item, args.data); return item },
    async delete(args) { calls.push([model, 'delete', args]); const i = rows[model].findIndex(x => matches(x, args.where)); if (i < 0) { const e = new Error('missing'); e.code = 'P2025'; throw e } return rows[model].splice(i, 1)[0] }
  }
  return mock
}
const input = { monthYear: '2026-12', categoryId: 'cat-a', limit: '12.00' }
test('reads constrain budget queries to actor', async () => {
  const d = db({ budget: [{ id: 'a', userId: a.userId, monthYear: '2026-12' }, { id: 'b', userId: b.userId, monthYear: '2026-12' }] })
  assert.equal((await service.getAllBudgets(a, d)).length, 1)
  assert.equal(await service.getBudgetById('b', a, d), null)
  await service.getBudgetsByMonth('2026-12', a, d)
  assert.ok(d.calls.every(([, , x]) => x.where.userId === a.userId))
})
test('create assigns owner and scopes category and duplicate lookup', async () => {
  const d = db({ category: [{ id: 'cat-a', userId: a.userId, type: 'expense' }] })
  await service.createBudget(input, a, d)
  assert.equal(d.calls.find(([m, op]) => m === 'budget' && op === 'create')[2].data.userId, a.userId)
  assert.ok(d.calls.filter(([m]) => m === 'budget').every(([, op, args]) => op === 'create' || args.where.userId === a.userId))
  assert.equal(d.calls.find(([m]) => m === 'category')[2].where.userId, a.userId)
})
test('foreign and non-expense categories fail without leaking details', async () => {
  const d = db({ category: [{ id: 'foreign', userId: b.userId, type: 'expense' }, { id: 'income', userId: a.userId, type: 'income' }] })
  await assert.rejects(service.createBudget({ ...input, categoryId: 'foreign' }, a, d), { code: 'CATEGORY_NOT_FOUND' })
  await assert.rejects(service.createBudget({ ...input, categoryId: 'income' }, a, d), { code: 'INVALID_CATEGORY_TYPE' })
})
test('update and delete constrain mutations; foreign budget is not found', async () => {
  const d = db({ budget: [{ id: 'foreign', userId: b.userId }], category: [{ id: 'cat-a', userId: a.userId, type: 'expense' }] })
  await assert.rejects(service.updateBudget('foreign', input, a, d), { code: 'P2025' })
  await assert.rejects(service.deleteBudget('foreign', a, d), { code: 'P2025' })
  assert.ok(d.calls.filter(([, op]) => op === 'update' || op === 'delete').every(([, , args]) => args.where.userId === a.userId))
})

test('update writes only the actor-owned budget', async () => {
  const d = db({
    budget: [
      { id: 'owned', userId: a.userId, monthYear: '2026-11', limit: '1.00' },
      { id: 'foreign', userId: b.userId, monthYear: '2026-11', limit: '2.00' }
    ],
    category: [{ id: 'cat-a', userId: a.userId, type: 'expense' }]
  })

  await service.updateBudget('owned', input, a, d)
  assert.deepEqual(d.calls.find(([model, op]) => model === 'budget' && op === 'update')[2].where, {
    id: 'owned',
    userId: a.userId
  })
  assert.equal(d.rows.budget.find(row => row.id === 'foreign').monthYear, '2026-11')
})
