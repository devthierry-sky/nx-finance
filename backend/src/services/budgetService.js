import { prisma } from '../lib/prisma.js'
import { ownerWhere, assertActor } from '../lib/scoping.js'

function serializeBudget(budget) {
  if (!budget) return null
  return { ...budget, limit: Number(budget.limit) }
}

export async function getAllBudgets(actor, db = prisma) {
  const budgets = await db.budget.findMany({
    where: ownerWhere(actor),
    orderBy: [{ monthYear: 'desc' }, { createdAt: 'desc' }]
  })
  return budgets.map(serializeBudget)
}

export async function getBudgetById(id, actor, db = prisma) {
  return serializeBudget(await db.budget.findFirst({ where: ownerWhere(actor, { id }) }))
}

export async function getBudgetsByMonth(monthYear, actor, db = prisma) {
  const budgets = await db.budget.findMany({
    where: ownerWhere(actor, { monthYear }),
    orderBy: { createdAt: 'desc' }
  })
  return budgets.map(serializeBudget)
}

export async function copyBudgets({ sourceMonth, targetMonth }, actor, db = prisma) {
  assertActor(actor)
  if (sourceMonth === targetMonth) {
    const error = new Error('Escolha meses diferentes para copiar os orçamentos.')
    error.code = 'INVALID_BUDGET_COPY'
    throw error
  }
  const source = await db.budget.findMany({ where: ownerWhere(actor, { monthYear: sourceMonth, categoryId: { not: null } }) })
  const existing = await db.budget.findMany({ where: ownerWhere(actor, { monthYear: targetMonth }), select: { categoryId: true } })
  const existingCategories = new Set(existing.map(item => item.categoryId).filter(Boolean))
  const rows = source.filter(item => !existingCategories.has(item.categoryId)).map(item => ({
    userId: actor.userId, monthYear: targetMonth, categoryId: item.categoryId, limit: item.limit
  }))
  const result = rows.length ? await db.budget.createMany({ data: rows, skipDuplicates: true }) : { count: 0 }
  return { copied: result.count, skipped: source.length - result.count }
}

async function validateExpenseCategory(categoryId, actor, db) {
  if (!categoryId) return
  const category = await db.category.findFirst({
    where: ownerWhere(actor, { id: categoryId })
  })
  if (!category) {
    const error = new Error('Categoria não encontrada.')
    error.code = 'CATEGORY_NOT_FOUND'
    throw error
  }
  if (category.type !== 'expense') {
    const error = new Error('O orçamento deve utilizar uma categoria de despesa.')
    error.code = 'INVALID_CATEGORY_TYPE'
    throw error
  }
}

async function assertNoDuplicate(monthYear, categoryId, actor, db, excludeId = null) {
  if (!categoryId) return
  const existing = await db.budget.findFirst({
    where: ownerWhere(actor, {
      monthYear,
      categoryId,
      ...(excludeId ? { id: { not: excludeId } } : {})
    })
  })
  if (existing) {
    const error = new Error('Já existe um orçamento para esta categoria neste mês.')
    error.code = 'BUDGET_CONFLICT'
    throw error
  }
}

export async function createBudget(data, actor, db = prisma) {
  assertActor(actor)
  await validateExpenseCategory(data.categoryId, actor, db)
  await assertNoDuplicate(data.monthYear, data.categoryId, actor, db)
  const budget = await db.budget.create({
    data: { monthYear: data.monthYear, categoryId: data.categoryId ?? null, limit: data.limit, userId: actor.userId }
  })
  return serializeBudget(budget)
}

export async function updateBudget(id, data, actor, db = prisma) {
  await validateExpenseCategory(data.categoryId, actor, db)
  await assertNoDuplicate(data.monthYear, data.categoryId, actor, db, id)
  return serializeBudget(await db.budget.update({
    where: ownerWhere(actor, { id }),
    data: { monthYear: data.monthYear, categoryId: data.categoryId ?? null, limit: data.limit }
  }))
}

export async function deleteBudget(id, actor, db = prisma) {
  return db.budget.delete({ where: ownerWhere(actor, { id }) })
}
