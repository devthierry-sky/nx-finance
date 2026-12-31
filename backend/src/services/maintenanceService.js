import { z } from 'zod'
import { prisma } from '../lib/prisma.js'
import { getStoredAttachmentKeys, removeStoredAttachmentFiles } from './transactionAttachmentService.js'
import { formatDateOnly } from '../lib/dates.js'
import { assertActor, ownerWhere } from '../lib/scoping.js'

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/
const MONTH_YEAR_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/
const MAX_RECORDS_PER_ENTITY = 20000

export class MaintenanceError extends Error {
  constructor(message, statusCode = 400, details = null) {
    super(message)
    this.name = 'MaintenanceError'
    this.statusCode = statusCode
    this.details = details
  }
}

const formatDate = formatDateOnly
const toNumber = value => (value === null || value === undefined ? null : Number(value))

function toDate(value) {
  return value ? new Date(`${value}T00:00:00.000Z`) : null
}

function toTimestamp(value) {
  if (!value) return undefined
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? undefined : date
}

const dateString = z.string().regex(DATE_PATTERN, 'Data deve usar YYYY-MM-DD.').refine(
  value => {
    const date = new Date(`${value}T00:00:00.000Z`)
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
  },
  'Data inválida.'
)

const isValidDateString = value => {
  if (!DATE_PATTERN.test(value)) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

const monthYearString = z.string().regex(MONTH_YEAR_PATTERN, 'Mês deve usar YYYY-MM.')

const amountValue = z
  .union([z.number().finite(), z.string().trim().min(1)])
  .transform(value => (typeof value === 'number' ? value : Number(value.replace(',', '.'))))
  .refine(value => Number.isFinite(value), 'Valor inválido.')

const positiveAmount = amountValue.refine(value => value > 0, 'O valor deve ser positivo.')
const nonNegativeAmount = amountValue.refine(value => value >= 0, 'O valor não pode ser negativo.')

const optionalId = z.string().trim().min(1).max(100).optional()
const timestamp = z.string().optional()
const nullableText = z.string().max(2000).nullable().optional()
const nullableId = z.string().max(100).nullable().optional()
const nullableNumber = z.union([z.number().finite(), z.string()]).nullable().optional()
  .transform(value => {
    if (value === null || value === undefined || value === '') return null
    const number = Number(value)
    return Number.isFinite(number) ? number : null
  })

const categorySchema = z.object({
  id: optionalId,
  name: z.string().trim().min(1).max(50),
  type: z.enum(['income', 'expense', 'investment']),
  icon: nullableText,
  color: nullableText,
  createdAt: timestamp,
  updatedAt: timestamp
})

const investmentSchema = z.object({
  id: optionalId,
  name: z.string().trim().min(1).max(100),
  type: z.string().trim().min(1).max(100),
  institution: z.string().trim().optional().default(''),
  amount: nonNegativeAmount,
  date: dateString,
  notes: nullableText,
  ticker: nullableText,
  cdiPercent: nullableNumber,
  quantity: nullableNumber,
  currentPrice: nullableNumber,
  fixedIncomeType: nullableText,
  indexer: nullableText,
  rate: nullableNumber,
  remuneration: nullableText,
  liquidity: nullableText,
  maturityDate: dateString.nullable().optional(),
  marketPrice: nullableNumber,
  marketPriceAt: z.string().nullable().optional(),
  marketChange: nullableNumber,
  marketChangePercent: nullableNumber,
  marketVolume: nullableNumber,
  marketSource: nullableText,
  createdAt: timestamp,
  updatedAt: timestamp
})

const recurringBillSchema = z.object({
  id: optionalId,
  description: z.string().trim().min(1).max(100),
  amount: positiveAmount,
  amountMode: z.enum(['fixed', 'variable']).default('fixed'),
  categoryId: nullableId,
  creditCardId: nullableId.optional(),
  dueDay: z.number().int().min(1).max(31),
  frequency: z.enum(['weekly', 'biweekly', 'monthly', 'quarterly', 'semiannual', 'yearly']),
  startDate: dateString,
  endDate: dateString.nullable().optional(),
  paidOccurrences: z.array(dateString).optional().default([])
    .transform(values => [...new Set(values)].sort()),
  occurrenceAmounts: z.record(z.string(), z.number().finite().positive())
    .refine(
      values => Object.keys(values).every(isValidDateString),
      'As chaves de occurrenceAmounts devem ser datas YYYY-MM-DD.'
    )
    .optional()
    .default({}),
  legacyStatusMigrated: z.boolean().optional().default(false),
  autoCreate: z.boolean().optional().default(false),
  createdAt: timestamp,
  updatedAt: timestamp
}).refine(data => !data.endDate || data.endDate >= data.startDate, {
  message: 'A data final não pode ser anterior à data inicial.',
  path: ['endDate']
})

const creditCardSchema = z.object({
  id: optionalId,
  name: z.string().trim().min(1).max(80),
  brand: nullableText,
  lastFour: z.string().regex(/^\d{4}$/).nullable().optional(),
  creditLimit: nullableNumber,
  closingDay: z.number().int().min(1).max(31),
  dueDay: z.number().int().min(1).max(31),
  color: nullableText,
  createdAt: timestamp,
  updatedAt: timestamp
})

const transactionSchema = z.object({
  id: optionalId,
  description: z.string().trim().min(1).max(100),
  amount: positiveAmount,
  type: z.enum(['income', 'expense', 'investment']),
  date: dateString,
  categoryId: nullableId,
  notes: nullableText,
  recurringBillId: nullableId,
  recurringOccurrenceDate: dateString.nullable().optional(),
  investmentId: nullableId,
  creditCardId: nullableId,
  createdAt: timestamp,
  updatedAt: timestamp
})

const budgetSchema = z.object({
  id: optionalId,
  monthYear: monthYearString,
  categoryId: nullableId,
  limit: positiveAmount,
  createdAt: timestamp,
  updatedAt: timestamp
})

const goalSchema = z.object({
  id: optionalId,
  name: z.string().trim().min(1).max(100),
  targetAmount: positiveAmount,
  currentAmount: nonNegativeAmount.optional(),
  deadline: dateString.nullable().optional(),
  categoryId: nullableId,
  createdAt: timestamp,
  updatedAt: timestamp
})

const occurrenceSchema = z.object({
  id: optionalId,
  recurringBillId: z.string().trim().min(1).max(100),
  dueDate: dateString,
  amount: positiveAmount,
  isPaid: z.boolean().optional().default(false),
  paidAt: z.string().nullable().optional(),
  transactionId: nullableId,
  createdAt: timestamp,
  updatedAt: timestamp
})

const investmentTransactionSchema = z.object({
  id: optionalId,
  investmentId: z.string().trim().min(1).max(100),
  type: z.enum(['buy', 'sell', 'contribution', 'redemption', 'initial_position']),
  date: dateString,
  quantity: nullableNumber,
  unitPrice: nullableNumber,
  fees: nonNegativeAmount.optional(),
  grossAmount: nonNegativeAmount,
  netAmount: nonNegativeAmount,
  notes: nullableText,
  transactionId: nullableId,
  createdAt: timestamp,
  updatedAt: timestamp
})

const investmentIncomeSchema = z.object({
  id: optionalId,
  investmentId: z.string().trim().min(1).max(100),
  type: z.enum(['dividend', 'jcp', 'fii_yield', 'other']),
  exDate: dateString.nullable().optional(),
  paymentDate: dateString,
  quantity: nullableNumber,
  unitAmount: nullableNumber,
  grossAmount: nonNegativeAmount,
  taxes: nonNegativeAmount.optional(),
  netAmount: nonNegativeAmount,
  status: z.enum(['pending', 'received']).optional().default('received'),
  source: nullableText,
  externalId: z.string().max(200).nullable().optional(),
  notes: nullableText,
  createdAt: timestamp,
  updatedAt: timestamp
})

const isoDateTime = z.string().refine(
  value => !Number.isNaN(new Date(value).getTime()),
  'Data/hora inválida.'
)

const investmentPriceSchema = z.object({
  id: optionalId,
  investmentId: z.string().trim().min(1).max(100),
  ticker: z.string().trim().min(1).max(20),
  price: positiveAmount,
  change: nullableNumber,
  changePercent: nullableNumber,
  volume: nullableNumber,
  source: z.string().trim().min(1).max(50).optional().default('brapi'),
  quotedAt: isoDateTime,
  createdAt: timestamp
})

const investmentBenchmarkSchema = z.object({
  id: optionalId,
  benchmark: z.string().trim().min(1).max(30),
  date: dateString,
  value: positiveAmount,
  source: z.string().trim().min(1).max(50),
  createdAt: timestamp
})

const investmentAllocationTargetSchema = z.object({
  id: optionalId,
  assetClass: z.string().trim().min(1).max(50),
  targetPercent: nonNegativeAmount.refine(
    value => value <= 100,
    'O percentual deve estar entre 0 e 100.'
  ),
  createdAt: timestamp,
  updatedAt: timestamp
})

const creditCardInvoiceSchema = z.object({
  id: optionalId,
  creditCardId: z.string().trim().min(1).max(100),
  periodStart: dateString,
  periodEnd: dateString,
  dueDate: dateString,
  paidAt: timestamp.nullable().optional(),
  paidAmount: nullableNumber,
  createdAt: timestamp,
  updatedAt: timestamp
})

const transactionAttachmentSchema = z.object({
  id: optionalId,
  transactionId: z.string().trim().min(1).max(100),
  storageKey: z.string().trim().min(1).max(180),
  originalName: z.string().trim().min(1).max(180),
  mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']),
  byteSize: z.number().int().positive().max(8 * 1024 * 1024),
  createdAt: timestamp
})

const entityList = schema => z.array(schema).max(MAX_RECORDS_PER_ENTITY).optional().default([])

const importDataSchema = z.object({
  categories: entityList(categorySchema),
  investments: entityList(investmentSchema),
  recurringBills: entityList(recurringBillSchema),
  creditCards: entityList(creditCardSchema),
  creditCardInvoices: entityList(creditCardInvoiceSchema),
  recurringBillOccurrences: entityList(occurrenceSchema),
  transactions: entityList(transactionSchema),
  transactionAttachments: entityList(transactionAttachmentSchema),
  budgets: entityList(budgetSchema),
  goals: entityList(goalSchema),
  investmentTransactions: entityList(investmentTransactionSchema),
  investmentIncomes: entityList(investmentIncomeSchema),
  investmentPriceHistory: entityList(investmentPriceSchema),
  investmentBenchmarkHistory: entityList(investmentBenchmarkSchema),
  investmentAllocationTargets: entityList(investmentAllocationTargetSchema)
})

const importSchema = z.object({
  mode: z.enum(['merge', 'replace']).optional().default('merge'),
  confirmation: z.string().optional(),
  data: importDataSchema
})

export function validateImportPayload(body) {
  const candidate = body?.data
    ? body
    : { mode: body?.mode, confirmation: body?.confirmation, data: body }

  const result = importSchema.safeParse(candidate)

  if (!result.success) {
    throw new MaintenanceError(
      'Backup inválido.',
      400,
      result.error.flatten()
    )
  }

  const parsed = result.data
  const entities = [
    'creditCardInvoices',
    'categories',
    'investments',
    'recurringBills',
    'recurringBillOccurrences',
    'transactions',
    'transactionAttachments',
    'budgets',
    'goals',
    'investmentTransactions',
    'investmentIncomes',
    'investmentPriceHistory',
    'investmentBenchmarkHistory',
    'investmentAllocationTargets'
  ]
  let total = 0

  for (const entity of entities) {
    const seen = new Set()

    for (const record of parsed.data[entity]) {
      total += 1

      if (record.id && seen.has(record.id)) {
        throw new MaintenanceError(
          `ID duplicado em ${entity}: ${record.id}. Corrija o backup antes de importar.`,
          400
        )
      }

      if (record.id) seen.add(record.id)
    }
  }

  const occurrenceKeys = new Set()
  for (const occurrence of parsed.data.recurringBillOccurrences) {
    const key = `${occurrence.recurringBillId}|${occurrence.dueDate}`
    if (occurrenceKeys.has(key)) {
      throw new MaintenanceError(
        `Ocorrência duplicada para a conta ${occurrence.recurringBillId} na data ${occurrence.dueDate}.`,
        400
      )
    }
    occurrenceKeys.add(key)
  }

  // Substituir com payload vazio apagaria tudo sem restaurar nada.
  if (parsed.mode === 'replace' && total === 0) {
    throw new MaintenanceError(
      'Backup vazio: a substituição apagaria todos os dados sem importar nenhum registro. Use o reset explícito se essa for a intenção.',
      400
    )
  }

  return parsed
}

function serializeCategory(category) {
  return { ...category }
}

function serializeInvestment(investment) {
  return {
    ...investment,
    amount: Number(investment.amount),
    date: formatDate(investment.date),
    cdiPercent: toNumber(investment.cdiPercent),
    quantity: toNumber(investment.quantity),
    currentPrice: toNumber(investment.currentPrice),
    rate: toNumber(investment.rate),
    maturityDate: formatDate(investment.maturityDate),
    marketPrice: toNumber(investment.marketPrice),
    marketPriceAt: investment.marketPriceAt ? investment.marketPriceAt.toISOString() : null,
    marketChange: toNumber(investment.marketChange),
    marketChangePercent: toNumber(investment.marketChangePercent),
    marketVolume: toNumber(investment.marketVolume)
  }
}

function serializeRecurringBill(bill) {
  const {
    paidOccurrences,
    occurrenceAmounts,
    legacyStatusMigrated,
    autoCreate,
    ...rest
  } = bill

  return {
    ...rest,
    amount: Number(bill.amount),
    startDate: formatDate(bill.startDate),
    endDate: formatDate(bill.endDate),
    autoCreate
  }
}

function serializeTransaction(transaction) {
  return {
    ...transaction,
    amount: Number(transaction.amount),
    date: formatDate(transaction.date),
    recurringOccurrenceDate: formatDate(transaction.recurringOccurrenceDate)
  }
}

function serializeBudget(budget) {
  return { ...budget, limit: Number(budget.limit) }
}

function serializeGoal(goal) {
  return {
    ...goal,
    targetAmount: Number(goal.targetAmount),
    currentAmount: Number(goal.currentAmount),
    deadline: formatDate(goal.deadline)
  }
}

export async function exportSnapshot(actor, client = prisma, { includeAttachmentMetadata = false } = {}) {
  assertActor(actor)
  // Sequencial: dentro de uma transação interativa o Prisma usa uma única
  // conexão e não suporta consultas concorrentes.
  const categories = await client.category.findMany({ where: ownerWhere(actor), orderBy: { name: 'asc' } })
  const categoryIds = categories.map(item => item.id)
  const investments = await client.investment.findMany({ where: ownerWhere(actor), orderBy: { createdAt: 'asc' } })
  const investmentIds = investments.map(item => item.id)
  const recurringBills = await client.recurringBill.findMany({ where: ownerWhere(actor), orderBy: { createdAt: 'asc' } })
  const recurringBillIds = recurringBills.map(item => item.id)
  const recurringBillOccurrences = await client.recurringBillOccurrence.findMany({
    where: { recurringBillId: { in: recurringBillIds } },
    orderBy: [{ recurringBillId: 'asc' }, { dueDate: 'asc' }]
  })
  const transactions = await client.transaction.findMany({ where: ownerWhere(actor), orderBy: { date: 'asc' } })
  const transactionAttachments = includeAttachmentMetadata
    ? await client.transactionAttachment.findMany({ where: ownerWhere(actor), orderBy: { createdAt: 'asc' } })
    : []
  const creditCards = await client.creditCard.findMany({ where: ownerWhere(actor), orderBy: { createdAt: 'asc' } })
  const creditCardInvoices = await client.creditCardInvoice.findMany({ where: ownerWhere(actor), orderBy: [{ periodEnd: 'asc' }, { createdAt: 'asc' }] })
  const budgets = await client.budget.findMany({ where: ownerWhere(actor), orderBy: [{ monthYear: 'asc' }, { createdAt: 'asc' }] })
  const goals = await client.goal.findMany({ where: ownerWhere(actor), orderBy: { createdAt: 'asc' } })
  const investmentTransactions = await client.investmentTransaction.findMany({
    where: { investmentId: { in: investmentIds } },
    orderBy: [{ investmentId: 'asc' }, { date: 'asc' }, { createdAt: 'asc' }]
  })
  const investmentIncomes = await client.investmentIncome.findMany({
    where: { investmentId: { in: investmentIds } },
    orderBy: [{ investmentId: 'asc' }, { paymentDate: 'asc' }]
  })
  const investmentPriceHistory = await client.investmentPriceHistory.findMany({
    where: { investmentId: { in: investmentIds } },
    orderBy: [{ investmentId: 'asc' }, { quotedAt: 'asc' }]
  })
  // Benchmark é referência global compartilhada: não inclui no backup pessoal.
  const investmentBenchmarkHistory = []
  const investmentAllocationTargets = await client.investmentAllocationTarget.findMany({
    where: ownerWhere(actor),
    orderBy: { assetClass: 'asc' }
  })

  return {
    version: 2,
    exportedAt: new Date().toISOString(),
    userId: actor.userId,
    categories: categories.map(serializeCategory),
    investments: investments.map(serializeInvestment),
    recurringBills: recurringBills.map(serializeRecurringBill),
    recurringBillOccurrences: recurringBillOccurrences.map(serializeOccurrence),
    transactions: transactions.map(serializeTransaction),
    transactionAttachments,
    creditCards: creditCards.map(card => ({ ...card, creditLimit: toNumber(card.creditLimit) })),
    creditCardInvoices: creditCardInvoices.map(invoice => ({ ...invoice, paidAmount: toNumber(invoice.paidAmount), periodStart: formatDate(invoice.periodStart), periodEnd: formatDate(invoice.periodEnd), dueDate: formatDate(invoice.dueDate), paidAt: invoice.paidAt?.toISOString() ?? null })),
    budgets: budgets.map(serializeBudget),
    goals: goals.map(serializeGoal),
    investmentTransactions: investmentTransactions.map(serializeInvestmentTransaction),
    investmentIncomes: investmentIncomes.map(serializeInvestmentIncome),
    investmentPriceHistory: investmentPriceHistory.map(serializeInvestmentPrice),
    investmentBenchmarkHistory,
    investmentAllocationTargets: investmentAllocationTargets.map(serializeAllocationTarget)
  }
}

function serializeInvestmentTransaction(operation) {
  return {
    ...operation,
    date: formatDate(operation.date),
    quantity: toNumber(operation.quantity),
    unitPrice: toNumber(operation.unitPrice),
    fees: Number(operation.fees),
    grossAmount: Number(operation.grossAmount),
    netAmount: Number(operation.netAmount)
  }
}

function serializeInvestmentIncome(income) {
  return {
    ...income,
    exDate: income.exDate ? formatDate(income.exDate) : null,
    paymentDate: formatDate(income.paymentDate),
    quantity: toNumber(income.quantity),
    unitAmount: toNumber(income.unitAmount),
    grossAmount: Number(income.grossAmount),
    taxes: Number(income.taxes),
    netAmount: Number(income.netAmount)
  }
}

function serializeInvestmentPrice(price) {
  return {
    ...price,
    price: Number(price.price),
    change: toNumber(price.change),
    changePercent: toNumber(price.changePercent),
    volume: toNumber(price.volume),
    quotedAt: price.quotedAt.toISOString()
  }
}

function serializeBenchmark(benchmark) {
  return {
    ...benchmark,
    date: formatDate(benchmark.date),
    value: Number(benchmark.value)
  }
}

function serializeAllocationTarget(target) {
  return {
    ...target,
    targetPercent: Number(target.targetPercent)
  }
}

function serializeOccurrence(occurrence) {
  return {
    ...occurrence,
    dueDate: formatDate(occurrence.dueDate),
    amount: Number(occurrence.amount),
    paidAt: occurrence.paidAt ? occurrence.paidAt.toISOString() : null
  }
}

async function clearAll(tx, actor) {
  // Remove dados apenas do ator; históricos de benchmark são globais e mantidos.
  const investmentWhere = { investment: ownerWhere(actor) }
  const creditCardInvoices = await tx.creditCardInvoice.deleteMany({ where: ownerWhere(actor) })
  const transactionAttachments = await tx.transactionAttachment.deleteMany({ where: ownerWhere(actor) })
  const transactions = await tx.transaction.deleteMany({ where: ownerWhere(actor) })
  const creditCards = await tx.creditCard.deleteMany({ where: ownerWhere(actor) })
  const investmentTransactions = await tx.investmentTransaction.deleteMany({ where: investmentWhere })
  const investmentIncomes = await tx.investmentIncome.deleteMany({ where: investmentWhere })
  const investmentPriceHistory = await tx.investmentPriceHistory.deleteMany({ where: investmentWhere })
  const investmentBenchmarkHistory = { count: 0 }
  const investmentAllocationTargets = await tx.investmentAllocationTarget.deleteMany({ where: ownerWhere(actor) })
  const recurringBillOccurrences = await tx.recurringBillOccurrence.deleteMany({ where: { recurringBill: ownerWhere(actor) } })
  const recurringBills = await tx.recurringBill.deleteMany({ where: ownerWhere(actor) })
  const budgets = await tx.budget.deleteMany({ where: ownerWhere(actor) })
  const goals = await tx.goal.deleteMany({ where: ownerWhere(actor) })
  const investments = await tx.investment.deleteMany({ where: ownerWhere(actor) })
  const categories = await tx.category.deleteMany({ where: ownerWhere(actor) })

  return {
    transactions: transactions.count,
    transactionAttachments: transactionAttachments.count,
    creditCards: creditCards.count,
    creditCardInvoices: creditCardInvoices.count,
    investmentTransactions: investmentTransactions.count,
    investmentIncomes: investmentIncomes.count,
    investmentPriceHistory: investmentPriceHistory.count,
    investmentBenchmarkHistory: investmentBenchmarkHistory.count,
    investmentAllocationTargets: investmentAllocationTargets.count,
    recurringBillOccurrences: recurringBillOccurrences.count,
    recurringBills: recurringBills.count,
    budgets: budgets.count,
    goals: goals.count,
    investments: investments.count,
    categories: categories.count
  }
}

const pushWarning = (warnings, message) => {
  if (warnings.length < 200) warnings.push(message)
}

function createCounter() {
  return { created: 0, reused: 0, skipped: 0 }
}

export async function importSnapshot(input, options = {}) {
  const actor = assertActor(options.actor)
  const { mode, confirmation, data } = input

  if (mode === 'replace' && confirmation !== 'SUBSTITUIR') {
    throw new MaintenanceError(
      'Para substituir todos os dados confirme digitando SUBSTITUIR.',
      400
    )
  }

  const attachmentKeys = mode === 'replace' && !options.client
    ? await getStoredAttachmentKeys(actor.userId)
    : []

  const run = async tx => {
    const cleared = mode === 'replace' ? await clearAll(tx, actor) : null
    const warnings = []
    const report = {
      mode,
      cleared,
      categories: createCounter(),
      investments: createCounter(),
      recurringBills: createCounter(),
      creditCards: createCounter(),
      creditCardInvoices: createCounter(),
      recurringBillOccurrences: createCounter(),
      transactions: createCounter(),
      transactionAttachments: createCounter(),
      budgets: createCounter(),
      goals: createCounter(),
      investmentTransactions: createCounter(),
      investmentIncomes: createCounter(),
      investmentPriceHistory: createCounter(),
      investmentBenchmarkHistory: createCounter(),
      investmentAllocationTargets: createCounter(),
      warnings
    }

    const categoryMap = new Map()
    const categoryTypes = new Map()
    const investmentMap = new Map()
    const recurringBillMap = new Map()
    const creditCardMap = new Map()
    const transactionMap = new Map()

    for (const [index, category] of data.categories.entries()) {
      const sourceKey = category.id ?? `category-${index}`
      let existing = category.id
        ? await tx.category.findUnique({ where: { id: category.id } })
        : null

      if (existing && existing.userId !== actor.userId) {
        throw new MaintenanceError('O backup contém um ID de categoria que pertence a outra conta.', 409)
      }
      if (existing && (existing.type !== category.type ||
        existing.name.toLocaleLowerCase('pt-BR') !== category.name.toLocaleLowerCase('pt-BR'))) {
        pushWarning(warnings, `Categoria ${category.id} já existe com nome/tipo diferentes; mantida a versão do servidor.`)
      }

      if (!existing) {
        existing = await tx.category.findFirst({
          where: {
            userId: actor.userId,
            type: category.type,
            name: { equals: category.name, mode: 'insensitive' }
          }
        })
      }

      if (existing) {
        report.categories.reused += 1
      } else {
        existing = await tx.category.create({
          data: {
            ...(category.id ? { id: category.id } : {}),
            userId: actor.userId,
            name: category.name,
            type: category.type,
            icon: category.icon ?? null,
            color: category.color ?? null,
            ...(toTimestamp(category.createdAt) ? { createdAt: toTimestamp(category.createdAt) } : {}),
            ...(toTimestamp(category.updatedAt) ? { updatedAt: toTimestamp(category.updatedAt) } : {})
          }
        })
        report.categories.created += 1
      }

      categoryMap.set(sourceKey, existing.id)
      if (category.id) categoryMap.set(category.id, existing.id)
      categoryTypes.set(existing.id, existing.type)
    }

    for (const [index, investment] of data.investments.entries()) {
      const sourceKey = investment.id ?? `investment-${index}`
      let existing = investment.id
        ? await tx.investment.findUnique({ where: { id: investment.id } })
        : null

      if (existing && existing.userId !== actor.userId) {
        throw new MaintenanceError('O backup contém um ID de investimento que pertence a outra conta.', 409)
      }
      if (!existing) {
        existing = await tx.investment.findFirst({
          where: {
            userId: actor.userId,
            type: investment.type,
            name: { equals: investment.name, mode: 'insensitive' }
          }
        })
      }

      if (existing) {
        report.investments.reused += 1
      } else {
        existing = await tx.investment.create({
          data: {
            ...(investment.id ? { id: investment.id } : {}),
            userId: actor.userId,
            name: investment.name,
            type: investment.type,
            institution: investment.institution ?? '',
            amount: investment.amount,
            date: toDate(investment.date),
            notes: investment.notes ?? null,
            ticker: investment.ticker ?? null,
            cdiPercent: investment.cdiPercent ?? null,
            quantity: investment.quantity ?? null,
            currentPrice: investment.currentPrice ?? null,
            fixedIncomeType: investment.fixedIncomeType ?? null,
            indexer: investment.indexer ?? null,
            rate: investment.rate ?? null,
            remuneration: investment.remuneration ?? null,
            liquidity: investment.liquidity ?? null,
            maturityDate: investment.maturityDate ? toDate(investment.maturityDate) : null,
            marketPrice: investment.marketPrice ?? null,
            marketPriceAt: toTimestamp(investment.marketPriceAt) ?? null,
            marketChange: investment.marketChange ?? null,
            marketChangePercent: investment.marketChangePercent ?? null,
            marketVolume: investment.marketVolume ?? null,
            marketSource: investment.marketSource ?? null,
            ...(toTimestamp(investment.createdAt) ? { createdAt: toTimestamp(investment.createdAt) } : {}),
            ...(toTimestamp(investment.updatedAt) ? { updatedAt: toTimestamp(investment.updatedAt) } : {})
          }
        })
        report.investments.created += 1
      }

      investmentMap.set(sourceKey, existing.id)
      if (investment.id) investmentMap.set(investment.id, existing.id)
    }

    for (const [index, bill] of data.recurringBills.entries()) {
      const sourceKey = bill.id ?? `bill-${index}`
      let categoryId = bill.categoryId
        ? categoryMap.get(bill.categoryId) ?? null
        : null

      if (bill.categoryId && !categoryId) {
        pushWarning(warnings, `Conta recorrente ${bill.description}: categoria ${bill.categoryId} não encontrada; ficou sem categoria.`)
      }

      if (categoryId) {
        const categoryType = categoryTypes.get(categoryId)
        if (categoryType && categoryType !== 'expense') {
          pushWarning(warnings, `Conta recorrente ${bill.description}: a categoria não é de despesa; ficou sem categoria.`)
          categoryId = null
        }
      }

      let existing = bill.id
        ? await tx.recurringBill.findUnique({ where: { id: bill.id } })
        : null
      if (existing && existing.userId !== actor.userId) {
        throw new MaintenanceError('O backup contém um ID de conta recorrente que pertence a outra conta.', 409)
      }

      if (!existing) {
        existing = await tx.recurringBill.findFirst({
          where: {
            userId: actor.userId,
            description: bill.description,
            startDate: toDate(bill.startDate),
            frequency: bill.frequency,
            dueDay: bill.dueDay
          }
        })
      }

      if (existing) {
        report.recurringBills.reused += 1
      } else {
        existing = await tx.recurringBill.create({
          data: {
            ...(bill.id ? { id: bill.id } : {}),
            userId: actor.userId,
            description: bill.description,
            amount: bill.amount,
            amountMode: bill.amountMode,
            categoryId,
            dueDay: bill.dueDay,
            frequency: bill.frequency,
            startDate: toDate(bill.startDate),
            endDate: bill.endDate ? toDate(bill.endDate) : null,
            legacyStatusMigrated: bill.legacyStatusMigrated,
            autoCreate: bill.autoCreate,
            ...(toTimestamp(bill.createdAt) ? { createdAt: toTimestamp(bill.createdAt) } : {}),
            ...(toTimestamp(bill.updatedAt) ? { updatedAt: toTimestamp(bill.updatedAt) } : {})
          }
        })
        report.recurringBills.created += 1
      }

      recurringBillMap.set(sourceKey, existing.id)
      if (bill.id) recurringBillMap.set(bill.id, existing.id)
    }

    for (const [index, card] of data.creditCards.entries()) {
      const sourceKey = card.id ?? `credit-card-${index}`
      let existing = card.id ? await tx.creditCard.findUnique({ where: { id: card.id } }) : null
      if (existing && existing.userId !== actor.userId) throw new MaintenanceError('O backup contém um ID de cartão que pertence a outra conta.', 409)
      if (!existing) existing = await tx.creditCard.findFirst({ where: { userId: actor.userId, name: card.name, lastFour: card.lastFour ?? null } })
      if (existing) report.creditCards.reused += 1
      else {
        existing = await tx.creditCard.create({ data: {
          ...(card.id ? { id: card.id } : {}), userId: actor.userId, name: card.name,
          brand: card.brand ?? null, lastFour: card.lastFour ?? null, creditLimit: card.creditLimit,
          closingDay: card.closingDay, dueDay: card.dueDay, color: card.color ?? null,
          ...(toTimestamp(card.createdAt) ? { createdAt: toTimestamp(card.createdAt) } : {}),
          ...(toTimestamp(card.updatedAt) ? { updatedAt: toTimestamp(card.updatedAt) } : {})
        } })
        report.creditCards.created += 1
      }
      creditCardMap.set(sourceKey, existing.id)
      if (card.id) creditCardMap.set(card.id, existing.id)
    }

    // Cartões são importados depois das recorrentes: liga cada conta ao seu
    // cartão (se havia um) numa segunda passagem.
    for (const [index, bill] of data.recurringBills.entries()) {
      if (!bill.creditCardId) continue
      const billId = recurringBillMap.get(bill.id ?? `bill-${index}`)
      const creditCardId = creditCardMap.get(bill.creditCardId) ?? null
      if (billId) {
        await tx.recurringBill.update({
          where: { id: billId },
          data: { creditCardId, autoCreate: creditCardId ? true : bill.autoCreate }
        })
      }
    }

    async function upsertOccurrence({
      id,
      billId,
      dueDate,
      amount,
      isPaid,
      paidAt,
      createdAt,
      updatedAt
    }) {
      const where = {
        recurringBillId_dueDate: { recurringBillId: billId, dueDate: toDate(dueDate) }
      }
      const existing = await tx.recurringBillOccurrence.findUnique({ where })

      if (existing) {
        const parent = await tx.recurringBill.findFirst({
          where: ownerWhere(actor, { id: existing.recurringBillId }),
          select: { id: true }
        })
        if (!parent) throw new MaintenanceError('Ocorrência pertence a outro usuário.', 400)
        await tx.recurringBillOccurrence.update({
          where: { id: existing.id },
          data: {
            isPaid: existing.isPaid || Boolean(isPaid),
            paidAt: existing.paidAt ?? (isPaid ? toTimestamp(paidAt) ?? new Date() : null),
            amount: existing.isPaid ? existing.amount : amount
          }
        })
        report.recurringBillOccurrences.reused += 1
        return existing.id
      }

      if (id) {
        const idCollision = await tx.recurringBillOccurrence.findUnique({ where: { id } })
        if (idCollision) {
          const parent = await tx.recurringBill.findFirst({
            where: ownerWhere(actor, { id: idCollision.recurringBillId }),
            select: { id: true }
          })
          if (!parent) throw new MaintenanceError('O backup contém um ID de ocorrência que pertence a outra conta.', 409)
          pushWarning(warnings, 'Ocorrência com ID já usado foi ignorada para preservar o registro existente.')
          report.recurringBillOccurrences.skipped += 1
          return idCollision.id
        }
      }

      const created = await tx.recurringBillOccurrence.create({
        data: {
          ...(id ? { id } : {}),
          recurringBillId: billId,
          dueDate: toDate(dueDate),
          amount,
          isPaid: Boolean(isPaid),
          paidAt: isPaid ? toTimestamp(paidAt) ?? new Date() : null,
          ...(toTimestamp(createdAt) ? { createdAt: toTimestamp(createdAt) } : {}),
          ...(toTimestamp(updatedAt) ? { updatedAt: toTimestamp(updatedAt) } : {})
        }
      })
      report.recurringBillOccurrences.created += 1
      return created.id
    }

    const billsWithExplicitOccurrences = new Set(
      data.recurringBillOccurrences
        .map(occurrence => occurrence.recurringBillId)
        .filter(Boolean)
    )

    for (const occurrence of data.recurringBillOccurrences) {
      const billId = recurringBillMap.get(occurrence.recurringBillId)

      if (!billId) {
        pushWarning(warnings, `Ocorrência ${occurrence.dueDate}: conta recorrente não encontrada; ignorada.`)
        continue
      }

      await upsertOccurrence({
        id: occurrence.id,
        billId,
        dueDate: occurrence.dueDate,
        amount: occurrence.amount,
        isPaid: occurrence.isPaid,
        paidAt: occurrence.paidAt,
        createdAt: occurrence.createdAt,
        updatedAt: occurrence.updatedAt
      })
    }

    // Backups/migrações antigos trazem apenas paidOccurrences/occurrenceAmounts.
    for (const [index, bill] of data.recurringBills.entries()) {
      const sourceKey = bill.id ?? `bill-${index}`
      if (billsWithExplicitOccurrences.has(sourceKey)) continue
      if (bill.id && billsWithExplicitOccurrences.has(bill.id)) continue

      const billId = recurringBillMap.get(sourceKey)
      if (!billId) continue

      const paid = new Set(Array.isArray(bill.paidOccurrences) ? bill.paidOccurrences : [])
      const amounts = bill.occurrenceAmounts ?? {}
      const dates = new Set([...paid, ...Object.keys(amounts)])

      for (const dueDate of dates) {
        if (!isValidDateString(dueDate)) {
          pushWarning(warnings, `Ocorrência ${dueDate}: data inválida; ignorada.`)
          continue
        }

        const amount = Number(amounts[dueDate] ?? bill.amount)
        if (!(amount > 0)) {
          pushWarning(warnings, `Ocorrência ${dueDate}: valor inválido; ignorada.`)
          continue
        }

        await upsertOccurrence({
          billId,
          dueDate,
          amount,
          isPaid: paid.has(dueDate),
          paidAt: paid.has(dueDate) ? bill.updatedAt : null
        })
      }
    }

    for (const transaction of data.transactions) {
      if (transaction.id) {
        const existing = await tx.transaction.findUnique({ where: { id: transaction.id } })
        if (existing && existing.userId === actor.userId) {
          transactionMap.set(transaction.id, existing.id)
          report.transactions.skipped += 1
          continue
        }
        if (existing) throw new MaintenanceError('O backup contém um ID de movimentação que pertence a outra conta.', 409)
      }

      const categoryId = transaction.categoryId
        ? categoryMap.get(transaction.categoryId) ?? null
        : null
      const recurringBillId = transaction.recurringBillId
        ? recurringBillMap.get(transaction.recurringBillId) ?? null
        : null
      const investmentId = transaction.investmentId
        ? investmentMap.get(transaction.investmentId) ?? null
        : null
      const creditCardId = transaction.creditCardId
        ? creditCardMap.get(transaction.creditCardId) ?? null
        : null

      if (transaction.categoryId && !categoryId) {
        pushWarning(warnings, `Movimentação ${transaction.description}: categoria não encontrada; ficou sem categoria.`)
      }
      if (transaction.recurringBillId && !recurringBillId) {
        pushWarning(warnings, `Movimentação ${transaction.description}: conta recorrente não encontrada; vínculo removido.`)
      }
      if (transaction.investmentId && !investmentId) {
        pushWarning(warnings, `Movimentação ${transaction.description}: investimento não encontrado; vínculo removido.`)
      }

      let finalCategoryId = categoryId
      if (categoryId) {
        const categoryType = categoryTypes.get(categoryId)
        if (categoryType && categoryType !== transaction.type) {
          pushWarning(warnings, `Movimentação ${transaction.description}: categoria de tipo incompatível; ficou sem categoria.`)
          finalCategoryId = null
        }
      }

      let finalRecurringBillId = recurringBillId
      let finalOccurrenceDate = transaction.recurringOccurrenceDate
        ? toDate(transaction.recurringOccurrenceDate)
        : null

      if (Boolean(finalRecurringBillId) !== Boolean(finalOccurrenceDate)) {
        pushWarning(warnings, `Movimentação ${transaction.description}: vínculo de ocorrência incompleto; vínculo removido.`)
        finalRecurringBillId = null
        finalOccurrenceDate = null
      }

      let finalInvestmentId = investmentId
      if (finalInvestmentId && transaction.type !== 'investment') {
        pushWarning(warnings, `Movimentação ${transaction.description}: aporte só pode ser vinculado a investimento; vínculo removido.`)
        finalInvestmentId = null
      }

      // Evita P2002 quando a mesma ocorrência já tem movimentação no servidor
      // com outro ID (backup antigo, outra máquina etc.).
      if (finalRecurringBillId && finalOccurrenceDate) {
        const existingOccurrenceTransaction = await tx.transaction.findFirst({
          where: {
            userId: actor.userId,
            recurringBillId: finalRecurringBillId,
            recurringOccurrenceDate: finalOccurrenceDate
          }
        })

        if (existingOccurrenceTransaction) {
          pushWarning(warnings, `Movimentação ${transaction.description}: já existe uma movimentação para esta ocorrência; registro ignorado.`)
          report.transactions.skipped += 1
          continue
        }
      }

      await tx.transaction.create({
        data: {
          ...(transaction.id ? { id: transaction.id } : {}),
          userId: actor.userId,
          description: transaction.description,
          amount: transaction.amount,
          type: transaction.type,
          date: toDate(transaction.date),
          categoryId: finalCategoryId,
          notes: transaction.notes ?? null,
          recurringBillId: finalRecurringBillId,
          recurringOccurrenceDate: finalOccurrenceDate,
          investmentId: finalInvestmentId,
          creditCardId,
          ...(toTimestamp(transaction.createdAt) ? { createdAt: toTimestamp(transaction.createdAt) } : {}),
          ...(toTimestamp(transaction.updatedAt) ? { updatedAt: toTimestamp(transaction.updatedAt) } : {})
        }
      })
      if (transaction.id) transactionMap.set(transaction.id, transaction.id)
      report.transactions.created += 1
    }

    for (const attachment of data.transactionAttachments) {
      const transactionId = transactionMap.get(attachment.transactionId)
      if (!transactionId) {
        pushWarning(warnings, `Anexo ${attachment.originalName}: movimentação não encontrada; arquivo ignorado.`)
        continue
      }
      const existing = attachment.id
        ? await tx.transactionAttachment.findUnique({ where: { id: attachment.id } })
        : null
      if (existing) {
        if (existing.userId !== actor.userId) throw new MaintenanceError('O backup contém um ID de anexo que pertence a outra conta.', 409)
        report.transactionAttachments.reused += 1
        continue
      }
      await tx.transactionAttachment.create({
        data: {
          ...(attachment.id ? { id: attachment.id } : {}),
          userId: actor.userId,
          transactionId,
          storageKey: attachment.storageKey,
          originalName: attachment.originalName,
          mimeType: attachment.mimeType,
          byteSize: attachment.byteSize,
          ...(toTimestamp(attachment.createdAt) ? { createdAt: toTimestamp(attachment.createdAt) } : {})
        }
      })
      report.transactionAttachments.created += 1
    }

    // Reconcilia ocorrências pagas com suas movimentações (histórico nunca é apagado).
    const occurrencesToLink = await tx.recurringBillOccurrence.findMany({
      where: { isPaid: true, transactionId: null, recurringBill: ownerWhere(actor) }
    })

    for (const occurrence of occurrencesToLink) {
      const linked = await tx.transaction.findFirst({
        where: {
          userId: actor.userId,
          recurringBillId: occurrence.recurringBillId,
          recurringOccurrenceDate: occurrence.dueDate
        }
      })

      if (linked) {
        await tx.recurringBillOccurrence.update({
          where: { id: occurrence.id },
          data: { transactionId: linked.id, amount: linked.amount }
        })
      } else {
        pushWarning(
          warnings,
          `Ocorrência paga em ${formatDate(occurrence.dueDate)} sem movimentação correspondente; histórico mantido.`
        )
      }
    }

    for (const invoice of data.creditCardInvoices) {
      const creditCardId = creditCardMap.get(invoice.creditCardId)
      if (!creditCardId) {
        report.creditCardInvoices.skipped += 1
        pushWarning(warnings, `Fatura de ${invoice.periodEnd}: cartão não encontrado no backup.`)
        continue
      }
      const where = { creditCardId_periodEnd: { creditCardId, periodEnd: toDate(invoice.periodEnd) } }
      const existing = await tx.creditCardInvoice.findUnique({ where })
      if (existing) {
        const update = {}
        if (invoice.paidAt && !existing.paidAt) update.paidAt = toTimestamp(invoice.paidAt)
        if (invoice.paidAmount !== null && invoice.paidAmount !== undefined && existing.paidAmount === null) {
          update.paidAmount = invoice.paidAmount
        }
        if (Object.keys(update).length) await tx.creditCardInvoice.update({ where: { id: existing.id }, data: update })
        report.creditCardInvoices.reused += 1
      } else {
        await tx.creditCardInvoice.create({ data: {
          userId: actor.userId,
          creditCardId,
          periodStart: toDate(invoice.periodStart),
          periodEnd: toDate(invoice.periodEnd),
          dueDate: toDate(invoice.dueDate),
          paidAt: toTimestamp(invoice.paidAt),
          paidAmount: invoice.paidAmount ?? null,
          ...(toTimestamp(invoice.createdAt) ? { createdAt: toTimestamp(invoice.createdAt) } : {}),
          ...(toTimestamp(invoice.updatedAt) ? { updatedAt: toTimestamp(invoice.updatedAt) } : {})
        } })
        report.creditCardInvoices.created += 1
      }
    }

    for (const budget of data.budgets) {
      let categoryId = budget.categoryId
        ? categoryMap.get(budget.categoryId) ?? null
        : null

      if (categoryId) {
        const categoryType = categoryTypes.get(categoryId)
        if (categoryType && categoryType !== 'expense') {
          pushWarning(warnings, `Orçamento ${budget.monthYear}: a categoria não é de despesa; ficou sem categoria.`)
          categoryId = null
        }
      }

      let existing = budget.id
        ? await tx.budget.findUnique({ where: { id: budget.id } })
        : null
      if (existing && existing.userId !== actor.userId) {
        throw new MaintenanceError('O backup contém um ID de orçamento que pertence a outra conta.', 409)
      }

      if (!existing && categoryId) {
        existing = await tx.budget.findFirst({
          where: { userId: actor.userId, monthYear: budget.monthYear, categoryId }
        })
      }

      if (existing) {
        report.budgets.reused += 1
      } else {
        await tx.budget.create({
          data: {
            ...(budget.id ? { id: budget.id } : {}),
            userId: actor.userId,
            monthYear: budget.monthYear,
            categoryId,
            limit: budget.limit,
            ...(toTimestamp(budget.createdAt) ? { createdAt: toTimestamp(budget.createdAt) } : {}),
            ...(toTimestamp(budget.updatedAt) ? { updatedAt: toTimestamp(budget.updatedAt) } : {})
          }
        })
        report.budgets.created += 1
      }
    }

    for (const goal of data.goals) {
      const categoryId = goal.categoryId
        ? categoryMap.get(goal.categoryId) ?? null
        : null

      let existing = goal.id
        ? await tx.goal.findUnique({ where: { id: goal.id } })
        : null
      if (existing && existing.userId !== actor.userId) {
        throw new MaintenanceError('O backup contém um ID de meta que pertence a outra conta.', 409)
      }

      if (!existing) {
        existing = await tx.goal.findFirst({
          where: { userId: actor.userId, name: goal.name, deadline: goal.deadline ? toDate(goal.deadline) : null }
        })
      }

      if (existing) {
        report.goals.reused += 1
      } else {
        await tx.goal.create({
          data: {
            ...(goal.id ? { id: goal.id } : {}),
            userId: actor.userId,
            name: goal.name,
            targetAmount: goal.targetAmount,
            currentAmount: goal.currentAmount ?? 0,
            deadline: goal.deadline ? toDate(goal.deadline) : null,
            categoryId,
            ...(toTimestamp(goal.createdAt) ? { createdAt: toTimestamp(goal.createdAt) } : {}),
            ...(toTimestamp(goal.updatedAt) ? { updatedAt: toTimestamp(goal.updatedAt) } : {})
          }
        })
        report.goals.created += 1
      }
    }

    for (const operation of data.investmentTransactions) {
      const investmentId = investmentMap.get(operation.investmentId)

      if (!investmentId) {
        pushWarning(warnings, `Operação ${operation.date}: investimento não encontrado; ignorada.`)
        continue
      }

      let transactionId = null
      if (operation.transactionId) {
        const linkedId = transactionMap.get(operation.transactionId)
        const linked = linkedId
          ? await tx.transaction.findFirst({ where: ownerWhere(actor, { id: linkedId }) })
          : null
        if (linked) transactionId = linked.id
        else pushWarning(warnings, `Operação ${operation.date}: movimentação vinculada não encontrada; vínculo removido.`)
      }

      if (transactionId && !transactionMap.has(operation.transactionId)) transactionId = null

      let existing = operation.id
        ? await tx.investmentTransaction.findUnique({ where: { id: operation.id } })
        : null
      if (existing) {
        const parent = await tx.investment.findFirst({ where: ownerWhere(actor, { id: existing.investmentId }), select: { id: true } })
        if (!parent) throw new MaintenanceError('O backup contém um ID de operação de investimento que pertence a outra conta.', 409)
      }

      if (!existing && transactionId) {
        existing = await tx.investmentTransaction.findUnique({ where: { transactionId } })
        if (existing) {
          const parent = await tx.investment.findFirst({ where: ownerWhere(actor, { id: existing.investmentId }), select: { id: true } })
          if (!parent) throw new MaintenanceError('O backup contém um vínculo de operação que pertence a outra conta.', 409)
        }
      }

      if (existing) {
        report.investmentTransactions.reused += 1
        continue
      }

      await tx.investmentTransaction.create({
        data: {
          ...(operation.id ? { id: operation.id } : {}),
          investmentId,
          type: operation.type,
          date: toDate(operation.date),
          quantity: operation.quantity ?? null,
          unitPrice: operation.unitPrice ?? null,
          fees: operation.fees ?? 0,
          grossAmount: operation.grossAmount,
          netAmount: operation.netAmount,
          notes: operation.notes ?? null,
          transactionId,
          ...(toTimestamp(operation.createdAt) ? { createdAt: toTimestamp(operation.createdAt) } : {}),
          ...(toTimestamp(operation.updatedAt) ? { updatedAt: toTimestamp(operation.updatedAt) } : {})
        }
      })
      report.investmentTransactions.created += 1
    }

    for (const income of data.investmentIncomes) {
      const investmentId = investmentMap.get(income.investmentId)

      if (!investmentId) {
        pushWarning(warnings, `Provento ${income.paymentDate}: investimento não encontrado; ignorado.`)
        continue
      }

      let existing = income.id
        ? await tx.investmentIncome.findUnique({ where: { id: income.id } })
        : null
      if (existing) {
        const parent = await tx.investment.findFirst({ where: ownerWhere(actor, { id: existing.investmentId }), select: { id: true } })
        if (!parent) throw new MaintenanceError('O backup contém um ID de provento que pertence a outra conta.', 409)
      }

      if (!existing && income.externalId) {
        existing = await tx.investmentIncome.findUnique({
          where: { investmentId_externalId: { investmentId, externalId: income.externalId } }
        })
        if (existing) {
          const parent = await tx.investment.findFirst({ where: ownerWhere(actor, { id: existing.investmentId }), select: { id: true } })
          if (!parent) throw new MaintenanceError('O backup contém um identificador de provento que pertence a outra conta.', 409)
        }
      }

      if (existing) {
        report.investmentIncomes.reused += 1
        continue
      }

      await tx.investmentIncome.create({
        data: {
          ...(income.id ? { id: income.id } : {}),
          investmentId,
          type: income.type,
          exDate: income.exDate ? toDate(income.exDate) : null,
          paymentDate: toDate(income.paymentDate),
          quantity: income.quantity ?? null,
          unitAmount: income.unitAmount ?? null,
          grossAmount: income.grossAmount,
          taxes: income.taxes ?? 0,
          netAmount: income.netAmount,
          status: income.status,
          source: income.source ?? null,
          externalId: income.externalId ?? null,
          notes: income.notes ?? null,
          ...(toTimestamp(income.createdAt) ? { createdAt: toTimestamp(income.createdAt) } : {}),
          ...(toTimestamp(income.updatedAt) ? { updatedAt: toTimestamp(income.updatedAt) } : {})
        }
      })
      report.investmentIncomes.created += 1
    }

    for (const price of data.investmentPriceHistory) {
      const investmentId = investmentMap.get(price.investmentId)

      if (!investmentId) {
        pushWarning(warnings, `Histórico de preço ${price.ticker}: investimento não encontrado; ignorado.`)
        continue
      }

      const quotedAt = new Date(price.quotedAt)
      const existing = await tx.investmentPriceHistory.findUnique({
        where: {
          investmentId_source_quotedAt: {
            investmentId,
            source: price.source,
            quotedAt
          }
        }
      })
      if (existing) {
        const parent = await tx.investment.findFirst({ where: ownerWhere(actor, { id: existing.investmentId }), select: { id: true } })
        if (!parent) throw new MaintenanceError('O backup contém um histórico de preço que pertence a outra conta.', 409)
      }

      if (existing) {
        report.investmentPriceHistory.reused += 1
        continue
      }

      await tx.investmentPriceHistory.create({
        data: {
          ...(price.id ? { id: price.id } : {}),
          investmentId,
          ticker: price.ticker,
          price: price.price,
          change: price.change ?? null,
          changePercent: price.changePercent ?? null,
          volume: price.volume ?? null,
          source: price.source,
          quotedAt,
          ...(toTimestamp(price.createdAt) ? { createdAt: toTimestamp(price.createdAt) } : {})
        }
      })
      report.investmentPriceHistory.created += 1
    }

    report.investmentBenchmarkHistory.skipped = data.investmentBenchmarkHistory.length

    for (const target of data.investmentAllocationTargets) {
      if (target.id) {
        const idCollision = await tx.investmentAllocationTarget.findUnique({ where: { id: target.id } })
        if (idCollision && idCollision.userId !== actor.userId) {
          throw new MaintenanceError('O backup contém um ID de alocação que pertence a outra conta.', 409)
        }
      }
      const existing = await tx.investmentAllocationTarget.findFirst({
        where: { userId: actor.userId, assetClass: target.assetClass }
      })

      if (existing) {
        report.investmentAllocationTargets.reused += 1
        continue
      }

      await tx.investmentAllocationTarget.create({
        data: {
          ...(target.id ? { id: target.id } : {}),
          userId: actor.userId,
          assetClass: target.assetClass,
          targetPercent: target.targetPercent,
          ...(toTimestamp(target.createdAt) ? { createdAt: toTimestamp(target.createdAt) } : {}),
          ...(toTimestamp(target.updatedAt) ? { updatedAt: toTimestamp(target.updatedAt) } : {})
        }
      })
      report.investmentAllocationTargets.created += 1
    }

    const createdTotal = [
      'categories',
      'investments',
      'recurringBills',
      'creditCards',
      'creditCardInvoices',
      'recurringBillOccurrences',
      'transactions',
      'budgets',
      'goals',
      'investmentTransactions',
      'investmentIncomes',
      'investmentPriceHistory',
      'investmentBenchmarkHistory',
      'investmentAllocationTargets'
    ].reduce((sum, entity) => sum + report[entity].created, 0)

    // Um replace que não conseguiria importar nada apagaria tudo em vão.
    // Lançar aqui desfaz a limpeza (rollback da transação).
    if (mode === 'replace' && createdTotal === 0) {
      throw new MaintenanceError(
        'Nada pôde ser importado do backup; a substituição foi cancelada e os dados atuais foram mantidos.',
        400
      )
    }

    return report
  }

  // Testes de replace/reset podem passar uma transação externa que será
  // revertida ao final, sem tocar no banco real de forma persistente.
  const report = options.client
    ? await run(options.client)
    : await prisma.$transaction(run, { timeout: 60000, maxWait: 10000 })
  if (!options.client && attachmentKeys.length) await removeStoredAttachmentFiles(actor.userId, attachmentKeys)
  return report
}

export async function resetAllData(options = {}) {
  const actor = assertActor(options.actor)
  if (options.client) return clearAll(options.client, actor)
  const attachmentKeys = await getStoredAttachmentKeys(actor.userId)
  const result = await prisma.$transaction(async tx => clearAll(tx, actor), { timeout: 30000 })
  if (attachmentKeys.length) await removeStoredAttachmentFiles(actor.userId, attachmentKeys)
  return result
}
