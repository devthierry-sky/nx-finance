import { prisma } from '../lib/prisma.js'
import { formatDateOnly } from '../lib/dates.js'
import { assertActor, ownerWhere, assertOwnedResource } from '../lib/scoping.js'
import { enforcePlanLimit } from './billingService.js'

function serializeGoal(goal) {
  if (!goal) return null

  return {
    ...goal,
    targetAmount: Number(goal.targetAmount),
    currentAmount: Number(goal.currentAmount),
    deadline: formatDateOnly(goal.deadline)
  }
}

// Listar metas do actor
export async function getAllGoals(actor) {
  assertActor(actor)
  const goals = await prisma.goal.findMany({
    where: ownerWhere(actor),
    orderBy: [{ deadline: 'asc' }, { createdAt: 'desc' }]
  })

  return goals.map(serializeGoal)
}

// Buscar meta por ID do actor
export async function getGoalById(actor, id) {
  assertActor(actor)
  const goal = await assertOwnedResource(prisma, 'goal', id, actor)

  return serializeGoal(goal)
}

// Criar meta do actor
export async function createGoal(actor, data) {
  const { userId } = assertActor(actor)
  if (prisma.goal?.count) {
    const goalCount = await prisma.goal.count({ where: ownerWhere(actor) })
    await enforcePlanLimit(actor, 'goals', goalCount)
  }

  // Valida que a categoria (se informada) pertence ao mesmo actor
  if (data.categoryId) {
    await assertOwnedResource(prisma, 'category', data.categoryId, actor)
  }

  const goal = await prisma.goal.create({
    data: {
      userId,
      name: data.name,
      targetAmount: data.targetAmount,
      currentAmount: data.currentAmount ?? 0,
      deadline: data.deadline ? new Date(`${data.deadline}T00:00:00.000Z`) : null,
      categoryId: data.categoryId ?? null
    }
  })

  return serializeGoal(goal)
}

// Atualizar meta do actor
export async function updateGoal(actor, id, data) {
  assertActor(actor)
  await assertOwnedResource(prisma, 'goal', id, actor)

  // Valida que a categoria (se informada) pertence ao mesmo actor
  if (data.categoryId) {
    await assertOwnedResource(prisma, 'category', data.categoryId, actor)
  }

  const goal = await prisma.goal.update({
    where: ownerWhere(actor, { id }),
    data: {
      name: data.name,
      targetAmount: data.targetAmount,
      currentAmount: data.currentAmount,
      deadline: data.deadline ? new Date(`${data.deadline}T00:00:00.000Z`) : null,
      categoryId: data.categoryId ?? null
    }
  })

  return serializeGoal(goal)
}

// Excluir meta do actor
export async function deleteGoal(actor, id) {
  assertActor(actor)
  await assertOwnedResource(prisma, 'goal', id, actor)

  return prisma.goal.delete({
    where: ownerWhere(actor, { id })
  })
}
