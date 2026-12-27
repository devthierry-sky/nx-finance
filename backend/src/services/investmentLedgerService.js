
import { prisma } from '../lib/prisma.js'
import { formatDateOnly } from '../lib/dates.js'
import { withSerializableRetry } from '../lib/prismaTransactions.js'
import { ASSET_CLASSES } from '../lib/assetClasses.js'
import {
  InvestmentPositionError,
  replayOperations
} from './investmentPortfolioService.js'
import { assertActor, ownerWhere, parentOwnerWhere, assertOwnedResource } from '../lib/scoping.js'

const toDate = value => new Date(`${value}T00:00:00.000Z`)
const round = value => Math.round((Number(value) + Number.EPSILON) * 100) / 100

function serializeOperation(operation) {
  if (!operation) return null
  return {
    ...operation,
    date: formatDateOnly(operation.date),
    quantity: operation.quantity === null ? null : Number(operation.quantity),
    unitPrice: operation.unitPrice === null ? null : Number(operation.unitPrice),
    fees: Number(operation.fees),
    grossAmount: Number(operation.grossAmount),
    netAmount: Number(operation.netAmount)
  }
}

function serializeIncome(income) {
  if (!income) return null
  return {
    ...income,
    exDate: income.exDate ? formatDateOnly(income.exDate) : null,
    paymentDate: formatDateOnly(income.paymentDate),
    quantity: income.quantity === null ? null : Number(income.quantity),
    unitAmount: income.unitAmount === null ? null : Number(income.unitAmount),
    grossAmount: Number(income.grossAmount),
    taxes: Number(income.taxes),
    netAmount: Number(income.netAmount)
  }
}

function operationValues(input) {
  const fees = round(input.fees ?? 0)
  if (fees < 0) throw new InvestmentPositionError('As taxas não podem ser negativas.')

  const quantity = input.quantity === undefined || input.quantity === null || input.quantity === ''
    ? null
    : Number(input.quantity)
  const unitPrice = input.unitPrice === undefined || input.unitPrice === null || input.unitPrice === ''
    ? null
    : Number(input.unitPrice)
  const amount = input.amount === undefined || input.amount === null || input.amount === ''
    ? null
    : Number(input.amount)

  if (quantity !== null && (!Number.isFinite(quantity) || quantity <= 0)) {
    throw new InvestmentPositionError('A quantidade deve ser positiva.')
  }
  if (unitPrice !== null && (!Number.isFinite(unitPrice) || unitPrice <= 0)) {
    throw new InvestmentPositionError('O preço unitário deve ser positivo.')
  }
  if (amount !== null && (!Number.isFinite(amount) || amount <= 0)) {
    throw new InvestmentPositionError('O valor deve ser positivo.')
  }

  switch (input.type) {
    case 'buy':
    case 'sell': {
      if (quantity === null || unitPrice === null) {
        throw new InvestmentPositionError('Informe quantidade e preço unitário.')
      }
      const gross = round(quantity * unitPrice)
      const net = input.type === 'buy'
        ? round(gross + fees)
        : round(gross - fees)
      if (net < 0) throw new InvestmentPositionError('Taxas acima do valor da operação.')
      return { quantity, unitPrice, fees, grossAmount: gross, netAmount: net }
    }
    case 'contribution': {
      if (amount === null) throw new InvestmentPositionError('Informe o valor aplicado.')
      return { quantity, unitPrice, fees: 0, grossAmount: round(amount), netAmount: round(amount) }
    }
    case 'redemption': {
      if (amount === null) throw new InvestmentPositionError('Informe o valor resgatado.')
      return {
        quantity,
        unitPrice,
        fees,
        grossAmount: round(amount),
        netAmount: round(Math.max(0, amount - fees))
      }
    }
    case 'initial_position': {
      if (quantity !== null && unitPrice !== null) {
        const gross = round(quantity * unitPrice)
        return { quantity, unitPrice, fees: 0, grossAmount: gross, netAmount: gross }
      }
      if (amount === null) {
        throw new InvestmentPositionError('Informe a quantidade e o preço médio ou o valor total de custo.')
      }
      return { quantity, unitPrice, fees: 0, grossAmount: round(amount), netAmount: round(amount) }
    }
    default:
      throw new InvestmentPositionError('Tipo de operação inválido.')
  }
}

async function assertAsset(db, actor, investmentId) {
  await assertOwnedResource(db, 'investment', investmentId, actor)
  return { id: investmentId }
}

async function assertSellable(db, actor, investmentId, saleDate, saleQuantity, excludeId = null) {
  const operations = await db.investmentTransaction.findMany({
    where: parentOwnerWhere(actor, 'investment', {
      investmentId,
      ...(excludeId ? { id: { not: excludeId } } : {})
    }),
    orderBy: [{ date: 'asc' }, { createdAt: 'asc' }]
  })

  const replay = replayOperations(operations, { until: saleDate })

  if (saleQuantity > (replay.quantity ?? 0) + 1e-8) {
    throw new InvestmentPositionError(
      `Venda de ${saleQuantity} acima da posição disponível (${replay.quantity ?? 0}).`
    )
  }
}

export async function listInvestmentTransactions(actor, investmentId = null) {
  assertActor(actor)

  if (investmentId) {
    await assertOwnedResource(prisma, 'investment', investmentId, actor)
  }

  const operations = await prisma.investmentTransaction.findMany({
    where: parentOwnerWhere(actor, 'investment', investmentId ? { investmentId } : {}),
    orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
    include: {
      investment: { select: { id: true, name: true, ticker: true, type: true } }
    }
  })

  return operations.map(serializeOperation)
}

export async function createInvestmentTransaction(actor, investmentId, input) {
  const values = operationValues(input)

  return withSerializableRetry(async tx => {
    await assertAsset(tx, actor, investmentId)
    if (input.type === 'sell') {
      await assertSellable(tx, actor, investmentId, input.date, values.quantity)
    }

    const operation = await tx.investmentTransaction.create({
      data: {
        investmentId,
        type: input.type,
        date: toDate(input.date),
        notes: input.notes ?? null,
        ...values
      }
    })

    return serializeOperation(operation)
  })
}

export async function updateInvestmentTransaction(actor, investmentId, id, input) {
  const values = operationValues(input)

  return withSerializableRetry(async tx => {
    await assertAsset(tx, actor, investmentId)
    const current = await tx.investmentTransaction.findFirst({
      where: parentOwnerWhere(actor, 'investment', {
        id,
        investmentId
      })
    })
    if (!current) {
      const error = new Error('Operação não encontrada.')
      error.code = 'P2025'
      throw error
    }

    if (input.type === 'sell') {
      await assertSellable(tx, actor, investmentId, input.date, values.quantity, id)
    }

    const operation = await tx.investmentTransaction.update({
      where: { id: current.id },
      data: {
        type: input.type,
        date: toDate(input.date),
        notes: input.notes ?? null,
        ...values
      }
    })

    return serializeOperation(operation)
  })
}

export async function deleteInvestmentTransaction(actor, investmentId, id) {
  return withSerializableRetry(async tx => {
    await assertAsset(tx, actor, investmentId)
    const current = await tx.investmentTransaction.findFirst({
      where: parentOwnerWhere(actor, 'investment', {
        id,
        investmentId
      })
    })
    if (!current) {
      const error = new Error('Operação não encontrada.')
      error.code = 'P2025'
      throw error
    }

    const operation = await tx.investmentTransaction.delete({ where: { id: current.id } })
    return serializeOperation(operation)
  })
}

function incomeValues(input) {
  const quantity = input.quantity === undefined || input.quantity === null || input.quantity === ''
    ? null
    : Number(input.quantity)
  const unitAmount = input.unitAmount === undefined || input.unitAmount === null || input.unitAmount === ''
    ? null
    : Number(input.unitAmount)

  let grossAmount = input.grossAmount === undefined || input.grossAmount === null || input.grossAmount === ''
    ? null
    : Number(input.grossAmount)

  if (grossAmount === null && quantity !== null && unitAmount !== null) {
    grossAmount = round(quantity * unitAmount)
  }

  if (grossAmount === null || !Number.isFinite(grossAmount) || grossAmount < 0) {
    throw new InvestmentPositionError('Informe um valor bruto válido para o provento.')
  }

  const taxes = round(input.taxes ?? 0)
  if (taxes < 0) throw new InvestmentPositionError('Impostos não podem ser negativos.')

  return {
    type: input.type,
    exDate: input.exDate ? toDate(input.exDate) : null,
    paymentDate: toDate(input.paymentDate),
    quantity,
    unitAmount,
    grossAmount: round(grossAmount),
    taxes,
    netAmount: round(Math.max(0, grossAmount - taxes)),
    status: input.status === 'pending' ? 'pending' : 'received',
    source: input.source ?? 'manual',
    externalId: input.externalId ?? null,
    notes: input.notes ?? null
  }
}

export async function listIncomes(actor, filters = {}, { requireInvestment = false } = {}) {
  assertActor(actor)

  if (requireInvestment && filters.investmentId) {
    await assertOwnedResource(prisma, 'investment', filters.investmentId, actor)
  }

  const where = parentOwnerWhere(actor, 'investment')
  if (filters.status) where.investment.status = filters.status
  if (filters.type) where.investment.type = filters.type
  if (filters.year) {
    where.investment.paymentDate = {
      gte: new Date(`${filters.year}-01-01T00:00:00.000Z`),
      lte: new Date(`${filters.year}-12-31T00:00:00.000Z`)
    }
  }

  const incomes = await prisma.investmentIncome.findMany({
    where,
    orderBy: [{ paymentDate: 'desc' }],
    include: {
      investment: { select: { id: true, name: true, ticker: true, type: true } }
    }
  })

  return incomes.map(serializeIncome)
}

export async function createIncome(actor, investmentId, input) {
  const values = incomeValues(input)

  return withSerializableRetry(async tx => {
    await assertAsset(tx, actor, investmentId)
    const income = await tx.investmentIncome.create({
      data: { investmentId, ...values }
    })
    return serializeIncome(income)
  })
}

export async function updateIncome(actor, investmentId, id, input) {
  const values = incomeValues(input)

  return withSerializableRetry(async tx => {
    await assertAsset(tx, actor, investmentId)
    const current = await tx.investmentIncome.findFirst({
      where: parentOwnerWhere(actor, 'investment', {
        id,
        investmentId
      })
    })
    if (!current) {
      const error = new Error('Provento não encontrado.')
      error.code = 'P2025'
      throw error
    }
    const income = await tx.investmentIncome.update({
      where: { id: current.id },
      data: values
    })
    return serializeIncome(income)
  })
}

export async function deleteIncome(actor, investmentId, id) {
  return withSerializableRetry(async tx => {
    await assertAsset(tx, actor, investmentId)
    const current = await tx.investmentIncome.findFirst({
      where: parentOwnerWhere(actor, 'investment', {
        id,
        investmentId
      })
    })
    if (!current) {
      const error = new Error('Provento não encontrado.')
      error.code = 'P2025'
      throw error
    }

    const income = await tx.investmentIncome.delete({ where: { id: current.id } })
    return serializeIncome(income)
  })
}

export async function getAllocationTargets(actor) {
  assertActor(actor)
  const targets = await prisma.investmentAllocationTarget.findMany({
    where: ownerWhere(actor),
    orderBy: { assetClass: 'asc' }
  })

  const map = new Map(targets.map(target => [target.assetClass, Number(target.targetPercent)]))

  return ASSET_CLASSES.map(assetClass => ({
    assetClass,
    targetPercent: map.get(assetClass) ?? 0
  }))
}

export async function setAllocationTargets(actor, targets) {
  const { userId } = assertActor(actor)
  const normalized = targets.map(target => ({
    assetClass: target.assetClass,
    targetPercent: round(target.targetPercent)
  }))

  for (const target of normalized) {
    if (!ASSET_CLASSES.includes(target.assetClass)) {
      throw new InvestmentPositionError(`Classe de ativo inválida: ${target.assetClass}.`)
    }
    if (!Number.isFinite(target.targetPercent) || target.targetPercent < 0 || target.targetPercent > 100) {
      throw new InvestmentPositionError('Cada percentual deve estar entre 0 e 100.')
    }
  }

  const total = normalized.reduce((sum, target) => sum + target.targetPercent, 0)
  if (total > 100.01) {
    throw new InvestmentPositionError('A soma dos percentuais ideais não pode passar de 100%.')
  }

  return prisma.$transaction(async tx => {
    for (const target of normalized) {
      await tx.investmentAllocationTarget.upsert({
        where: { userId_assetClass: { userId, assetClass: target.assetClass } },
        create: { userId, ...target },
        update: { targetPercent: target.targetPercent }
      })
    }
  }).then(() => getAllocationTargets(actor))
}
