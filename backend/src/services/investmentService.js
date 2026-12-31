
import { prisma } from '../lib/prisma.js'
import { formatDateOnly } from '../lib/dates.js'
import { assertActor, ownerWhere, assertOwnedResource, ScopingError } from '../lib/scoping.js'
import { enforcePlanLimit } from './billingService.js'

const toNumber = value => value === null || value === undefined
  ? null
  : Number(value)

// Decimal e Date não sobrevivem ao JSON com a mesma semântica do frontend:
// valores viram Number (sem perder centavos) e datas viram YYYY-MM-DD.
function serializeInvestment(investment) {
  if (!investment) return null

  return {
    ...investment,
    amount: Number(investment.amount),
    date: formatDateOnly(investment.date),
    cdiPercent: toNumber(investment.cdiPercent),
    quantity: toNumber(investment.quantity),
    currentPrice: toNumber(investment.currentPrice),
    rate: toNumber(investment.rate),
    maturityDate: formatDateOnly(investment.maturityDate),
    marketPrice: toNumber(investment.marketPrice),
    marketChange: toNumber(investment.marketChange),
    marketChangePercent: toNumber(investment.marketChangePercent),
    marketVolume: toNumber(investment.marketVolume)
  }
}

// Listar todos os investimentos do actor
export async function getAllInvestments(actor) {
  assertActor(actor)
  const investments = await prisma.investment.findMany({
    where: ownerWhere(actor),
    orderBy: {
      createdAt: 'desc'
    }
  })

  return investments.map(serializeInvestment)
}

// Buscar investimento por ID do actor
export async function getInvestmentById(actor, id) {
  assertActor(actor)
  const investment = await assertOwnedResource(prisma, 'investment', id, actor)

  return serializeInvestment(investment)
}

// Criar investimento do actor
export async function createInvestment(actor, data) {
  const { userId } = assertActor(actor)
  await enforcePlanLimit(actor, 'investments')
  const name = data.name.trim()

  const existing = await prisma.investment.findFirst({
    where: ownerWhere(actor, {
      type: data.type,
      name: {
        equals: name,
        mode: 'insensitive'
      }
    })
  })

  if (existing) {
    throw createDuplicateError()
  }

  const investment = await prisma.investment.create({
    data: {
      userId,
      name,
      type: data.type,
      institution: data.institution ?? '',
      amount: data.amount ?? 0,
      date: data.date
        ? new Date(`${data.date}T00:00:00.000Z`)
        : new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`),
      notes: data.notes ?? null,
      ticker: data.ticker ?? null,
      cdiPercent: data.cdiPercent ?? null,
      quantity: data.quantity ?? null,
      currentPrice: data.currentPrice ?? null,
      currentPriceAt: data.currentPrice == null
        ? null
        : data.currentPriceAt
          ? new Date(data.currentPriceAt)
          : new Date(),
      fixedIncomeType: data.fixedIncomeType ?? null,
      indexer: data.indexer ?? null,
      rate: data.rate ?? null,
      remuneration: data.remuneration ?? null,
      liquidity: data.liquidity ?? null,
      maturityDate: data.maturityDate
        ? new Date(`${data.maturityDate}T00:00:00.000Z`)
        : null
    }
  })

  return serializeInvestment(investment)
}

function createDuplicateError() {
  const error = new Error(
    'Já existe um investimento com esse nome e essa classe.'
  )

  error.statusCode = 409

  return error
}

// Atualizar investimento do actor
export async function updateInvestment(actor, id, data) {
  assertActor(actor)
  const current = await assertOwnedResource(prisma, 'investment', id, actor)

  const name = (data.name ?? current.name).trim()
  const type = data.type ?? current.type

  const existing = await prisma.investment.findFirst({
    where: ownerWhere(actor, {
      id: { not: id },
      type,
      name: {
        equals: name,
        mode: 'insensitive'
      }
    })
  })

  if (existing) {
    throw createDuplicateError()
  }

  const investment = await prisma.investment.update({
    where: ownerWhere(actor, { id }),
    data: {
      ...data,
      // Valor manual salvo agora vira âncora datada: a rentabilidade
      // automática rende a partir dele, sem sobrescrever a correção.
      ...(data.currentPrice !== undefined && {
        currentPriceAt: data.currentPrice == null
          ? null
          : data.currentPriceAt
            ? new Date(data.currentPriceAt)
            : new Date()
      }),
      name,
      ...(data.date && {
        date: new Date(`${data.date}T00:00:00.000Z`)
      }),
      ...(data.maturityDate !== undefined && {
        maturityDate: data.maturityDate
          ? new Date(`${data.maturityDate}T00:00:00.000Z`)
          : null
      })
    }
  })

  return serializeInvestment(investment)
}

// Excluir investimento do actor
export async function deleteInvestment(actor, id) {
  assertActor(actor)
  await assertOwnedResource(prisma, 'investment', id, actor)

  return prisma.investment.delete({
    where: ownerWhere(actor, { id })
  })
}
