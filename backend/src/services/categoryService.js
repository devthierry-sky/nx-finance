import { prisma } from '../lib/prisma.js'
import { withSerializableRetry } from '../lib/prismaTransactions.js'
import { assertActor, ownerWhere, ScopingError } from '../lib/scoping.js'
import { enforcePlanLimit } from './billingService.js'

const CATEGORY_TYPE_COLORS = {
  income: '#3fb950',
  expense: '#f85149',
  investment: '#1f6feb'
}

const normalizeCategoryName = value =>
  String(value ?? '').trim().replace(/\s+/g, ' ')

const categoryNameKey = value =>
  normalizeCategoryName(value).toLocaleLowerCase('pt-BR')

export class CategoryError extends Error {
  constructor(field, message, code = 'CATEGORY_ERROR') {
    super(message)
    this.name = 'CategoryError'
    this.field = field
    this.code = code
    this.statusCode = code === 'CATEGORY_CONFLICT' ? 409 : 400
  }
}

function categoryData(input) {
  const type = input.type
  return {
    name: normalizeCategoryName(input.name),
    type,
    icon: input.icon ?? null,
    color: input.color ?? CATEGORY_TYPE_COLORS[type] ?? null
  }
}

async function assertUniqueName(db, name, type, actor, excludeId = null) {
  const key = categoryNameKey(name)
  const candidates = await db.category.findMany({
    where: ownerWhere(actor, {
      type,
      ...(excludeId ? { id: { not: excludeId } } : {})
    }),
    select: { id: true, name: true }
  })

  if (candidates.some(category => categoryNameKey(category.name) === key)) {
    throw new CategoryError(
      'name',
      'Já existe uma categoria com este nome neste tipo',
      'CATEGORY_CONFLICT'
    )
  }
}

async function countReferences(db, categoryId, actor) {
  const where = ownerWhere(actor, { categoryId })
  const transactions = await db.transaction.count({ where })
  const budgets = await db.budget.count({ where })
  const goals = await db.goal.count({ where })
  const recurringBills = await db.recurringBill.count({ where })

  return { transactions, budgets, goals, recurringBills }
}

export async function getAllCategories(actor, db = prisma) {
  return db.category.findMany({
    where: ownerWhere(actor),
    orderBy: {
      name: 'asc'
    }
  })
}

export async function getCategoryById(id, actor, db = prisma) {
  return db.category.findFirst({
    where: ownerWhere(actor, { id })
  })
}

export async function createCategory(input, actor, db = prisma) {
  const { userId } = assertActor(actor)
  if (db.category?.count) {
    const categoryCount = await db.category.count({ where: ownerWhere(actor) })
    await enforcePlanLimit(actor, 'categories', categoryCount, db)
  }
  const data = categoryData(input)
  await assertUniqueName(db, data.name, data.type, actor)

  return db.category.create({ data: { ...data, userId } })
}

export async function updateCategory(id, input, actor, db = prisma) {
  const data = categoryData(input)

  return db.$transaction(async tx => {
    const existing = await tx.category.findFirst({ where: ownerWhere(actor, { id }) })
    if (!existing) throw new ScopingError(404)

    await assertUniqueName(tx, data.name, data.type, actor, id)

    if (existing.type !== data.type) {
      const usage = await countReferences(tx, id, actor)

      if (Object.values(usage).some(count => count > 0)) {
        throw new CategoryError(
          'type',
          'O tipo não pode ser alterado porque esta categoria possui vínculos.'
        )
      }
    }

    return tx.category.update({
      where: ownerWhere(actor, { id }),
      data
    })
  })
}

export async function deleteCategory(
  id,
  actor,
  targetId = null,
  runTransaction = withSerializableRetry
) {
  return runTransaction(async tx => {
    const category = await tx.category.findFirst({ where: ownerWhere(actor, { id }) })

    if (!category) {
      const error = new Error('Categoria não encontrada.')
      error.code = 'P2025'
      throw error
    }

    if (!targetId) {
      const usage = await countReferences(tx, id, actor)

      // As FKs usam ON DELETE SET NULL: o histórico é preservado sem categoria.
      await tx.category.delete({ where: ownerWhere(actor, { id }) })

      return {
        category,
        target: null,
        transactions: usage.transactions,
        budgets: usage.budgets,
        goals: usage.goals,
        recurringBills: usage.recurringBills,
        mergedBudgets: 0
      }
    }

    const target = await tx.category.findFirst({ where: ownerWhere(actor, { id: targetId }) })

    if (!target) {
      throw new CategoryError('target', 'Categoria de destino não encontrada')
    }

    if (id === targetId) {
      throw new CategoryError('target', 'Selecione uma categoria de destino diferente')
    }

    if (category.type !== target.type) {
      throw new CategoryError('target', 'A categoria de destino deve ser do mesmo tipo')
    }

    const transactions = await tx.transaction.updateMany({
      where: ownerWhere(actor, { categoryId: id }),
      data: { categoryId: targetId }
    })
    const goals = await tx.goal.updateMany({
      where: ownerWhere(actor, { categoryId: id }),
      data: { categoryId: targetId }
    })
    const recurringBills = await tx.recurringBill.updateMany({
      where: ownerWhere(actor, { categoryId: id }),
      data: { categoryId: targetId }
    })

    const sourceBudgets = await tx.budget.findMany({
      where: ownerWhere(actor, { categoryId: id })
    })

    let mergedBudgets = 0

    for (const budget of sourceBudgets) {
      const targetBudget = await tx.budget.findFirst({
        where: {
          ...ownerWhere(actor, { categoryId: targetId }),
          monthYear: budget.monthYear,
          id: { not: budget.id }
        }
      })

      if (targetBudget) {
        await tx.budget.update({
          where: ownerWhere(actor, { id: targetBudget.id }),
          data: {
            limit: Math.round(
              (Number(targetBudget.limit) + Number(budget.limit)) * 100
            ) / 100
          }
        })
        await tx.budget.delete({ where: ownerWhere(actor, { id: budget.id }) })
        mergedBudgets += 1
      } else {
        await tx.budget.update({
          where: ownerWhere(actor, { id: budget.id }),
          data: { categoryId: targetId }
        })
      }
    }

    await tx.category.delete({ where: ownerWhere(actor, { id }) })

    return {
      category,
      target,
      transactions: transactions.count,
      budgets: sourceBudgets.length,
      goals: goals.count,
      recurringBills: recurringBills.count,
      mergedBudgets
    }
  })
}
