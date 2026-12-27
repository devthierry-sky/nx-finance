import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as categoryService from '../src/services/categoryService.js'
import { handleError } from '../src/controllers/categoryController.js'
import { ScopingError } from '../src/lib/scoping.js'

const actorA = Object.freeze({ userId: 'user-a', sessionId: 'session-a', mode: 'session' })
const actorB = Object.freeze({ userId: 'user-b', sessionId: 'session-b', mode: 'session' })

function matches(row, where = {}) {
  return Object.entries(where).every(([key, expected]) => {
    if (expected && typeof expected === 'object' && 'not' in expected) {
      return row[key] !== expected.not
    }
    return row[key] === expected
  })
}

function categoryDb(seed = {}) {
  const calls = []
  const data = {
    category: [...(seed.category ?? [])],
    transaction: [...(seed.transaction ?? [])],
    budget: [...(seed.budget ?? [])],
    goal: [...(seed.goal ?? [])],
    recurringBill: [...(seed.recurringBill ?? [])]
  }
  const db = { calls, data }

  for (const model of Object.keys(data)) {
    db[model] = {
      async findMany({ where = {} } = {}) {
        calls.push([model, 'findMany', where])
        return data[model].filter(row => matches(row, where))
      },
      async findFirst({ where = {} } = {}) {
        calls.push([model, 'findFirst', where])
        return data[model].find(row => matches(row, where)) ?? null
      },
      async count({ where = {} } = {}) {
        calls.push([model, 'count', where])
        return data[model].filter(row => matches(row, where)).length
      },
      async create({ data: values }) {
        calls.push([model, 'create', values])
        const record = { id: `${model}-${data[model].length + 1}`, ...values }
        data[model].push(record)
        return record
      },
      async update({ where, data: values }) {
        calls.push([model, 'update', where])
        const record = data[model].find(row => matches(row, where))
        if (!record) throw new Error('mock record not found')
        Object.assign(record, values)
        return record
      },
      async updateMany({ where, data: values }) {
        calls.push([model, 'updateMany', where])
        const records = data[model].filter(row => matches(row, where))
        records.forEach(record => Object.assign(record, values))
        return { count: records.length }
      },
      async delete({ where }) {
        calls.push([model, 'delete', where])
        const index = data[model].findIndex(row => matches(row, where))
        if (index < 0) throw new Error('mock record not found')
        return data[model].splice(index, 1)[0]
      }
    }
  }

  db.$transaction = callback => callback(db)
  return db
}

const runMockTransaction = db => callback => callback(db)
const input = { name: ' Alimentação  ', type: 'expense' }

test('categories are listed and fetched only inside the actor account', async () => {
  const db = categoryDb({
    category: [
      { id: 'cat-a', userId: actorA.userId, name: 'A' },
      { id: 'cat-b', userId: actorB.userId, name: 'B' }
    ]
  })

  assert.deepEqual(await categoryService.getAllCategories(actorA, db), [
    { id: 'cat-a', userId: actorA.userId, name: 'A' }
  ])
  assert.equal(await categoryService.getCategoryById('cat-b', actorA, db), null)
  assert.deepEqual(db.calls.map(([, method, where]) => [method, where]), [
    ['findMany', { userId: actorA.userId }],
    ['findFirst', { id: 'cat-b', userId: actorA.userId }]
  ])
})

test('category creation assigns the actor and scopes duplicate-name checks', async () => {
  const db = categoryDb({
    category: [{ id: 'cat-b', userId: actorB.userId, name: 'Alimentação', type: 'expense' }]
  })
  db.category.count = async ({ where = {} } = {}) => db.data.category.filter(row => matches(row, where)).length

  const created = await categoryService.createCategory(input, actorA, db)
  assert.equal(created.userId, actorA.userId)
  assert.equal(created.name, 'Alimentação')
  assert.deepEqual(db.calls[0], ['category', 'findMany', { type: 'expense', userId: actorA.userId }])
  assert.deepEqual(db.calls[1], ['category', 'create', { name: 'Alimentação', type: 'expense', icon: null, color: '#f85149', userId: actorA.userId }])
})

test('category update rejects an id owned by another actor', async () => {
  const db = categoryDb({
    category: [{ id: 'cat-b', userId: actorB.userId, name: 'B', type: 'expense' }]
  })

  await assert.rejects(
    categoryService.updateCategory('cat-b', input, actorA, db),
    error => error instanceof ScopingError && error.statusCode === 404
  )
  assert.equal(db.calls.some(([, method]) => method === 'update'), false)
})

test('category update writes only the actor-owned category', async () => {
  const db = categoryDb({
    category: [
      { id: 'cat-a', userId: actorA.userId, name: 'Antes', type: 'expense' },
      { id: 'cat-b', userId: actorB.userId, name: 'B', type: 'expense' }
    ]
  })

  const updated = await categoryService.updateCategory('cat-a', input, actorA, db)
  assert.equal(updated.name, 'Alimentação')
  assert.equal(db.data.category.find(row => row.id === 'cat-b').name, 'B')
  assert.deepEqual(db.calls.find(([, method]) => method === 'update')[2], {
    id: 'cat-a',
    userId: actorA.userId
  })
})

test('category deletion rejects an id owned by another actor', async () => {
  const db = categoryDb({
    category: [{ id: 'cat-b', userId: actorB.userId, name: 'B', type: 'expense' }]
  })

  await assert.rejects(
    categoryService.deleteCategory('cat-b', actorA, null, runMockTransaction(db)),
    error => error.code === 'P2025'
  )
  assert.equal(db.calls.some(([, method]) => method === 'delete'), false)
})

test('category reassignment rejects another actor’s target without moving records', async () => {
  const db = categoryDb({
    category: [
      { id: 'source', userId: actorA.userId, name: 'Origem', type: 'expense' },
      { id: 'foreign-target', userId: actorB.userId, name: 'Destino', type: 'expense' }
    ],
    transaction: [{ id: 'tx-a', userId: actorA.userId, categoryId: 'source' }]
  })

  await assert.rejects(
    categoryService.deleteCategory('source', actorA, 'foreign-target', runMockTransaction(db)),
    error => error instanceof categoryService.CategoryError && error.field === 'target'
  )
  assert.equal(db.calls.some(([, method]) => method === 'updateMany'), false)
  assert.equal(db.data.transaction[0].categoryId, 'source')
})

test('category reassignment moves only actor-owned records and deletes the source', async () => {
  const db = categoryDb({
    category: [
      { id: 'source', userId: actorA.userId, name: 'Origem', type: 'expense' },
      { id: 'target', userId: actorA.userId, name: 'Destino', type: 'expense' }
    ],
    transaction: [
      { id: 'tx-a', userId: actorA.userId, categoryId: 'source' },
      { id: 'tx-b', userId: actorB.userId, categoryId: 'source' }
    ]
  })

  const result = await categoryService.deleteCategory(
    'source', actorA, 'target', runMockTransaction(db)
  )
  assert.equal(result.target.id, 'target')
  assert.equal(db.data.transaction.find(row => row.id === 'tx-a').categoryId, 'target')
  assert.equal(db.data.transaction.find(row => row.id === 'tx-b').categoryId, 'source')
  assert.equal(db.data.category.some(row => row.id === 'source'), false)
  assert.equal(db.data.category.some(row => row.id === 'target'), true)
})

test('missing scoped categories return 404 instead of 500', () => {
  const response = {
    statusCode: null,
    body: null,
    status(code) { this.statusCode = code; return this },
    json(body) { this.body = body; return this }
  }

  handleError(new ScopingError(404), response, 'internal detail')
  assert.equal(response.statusCode, 404)
  assert.deepEqual(response.body, { error: 'Categoria não encontrada.' })
})
