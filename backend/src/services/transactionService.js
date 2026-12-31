import { prisma } from '../lib/prisma.js'
import { formatDateOnly } from '../lib/dates.js'
import { assertActor, ownerWhere } from '../lib/scoping.js'
import { withSerializableRetry } from '../lib/prismaTransactions.js'
import { enforcePlanLimit } from './billingService.js'

function serializeTransaction(transaction) {
  if (!transaction) return null

  return {
    ...transaction,
    amount: Number(transaction.amount),
    date: formatDateOnly(transaction.date),
    recurringOccurrenceDate: formatDateOnly(
      transaction.recurringOccurrenceDate
    )
  }
}

async function assertCategoryForType(db, categoryId, type, actor) {
  if (!categoryId) return

  const category = await db.category.findUnique({
    where: ownerWhere(actor, { id: categoryId })
  })

  if (!category || category.type !== type) {
    throw new Error('INVALID_CATEGORY')
  }
}

function assertRecurringLink(data) {
  const hasBill = Boolean(data.recurringBillId)
  const hasDate = Boolean(data.recurringOccurrenceDate)

  if (hasBill !== hasDate) {
    throw new Error('INVALID_RECURRING_LINK')
  }

  if (hasBill && data.type !== 'expense') {
    throw new Error('RECURRING_LINK_REQUIRES_EXPENSE')
  }

  if (data.investmentId && data.type !== 'investment') {
    throw new Error('INVALID_INVESTMENT')
  }

  if (data.creditCardId && data.type !== 'expense') {
    throw new Error('INVALID_CREDIT_CARD')
  }
}

function occurrenceDate(data) {
  return data.recurringOccurrenceDate
    ? new Date(`${data.recurringOccurrenceDate}T00:00:00.000Z`)
    : null
}

async function assertOwnedReferences(db, data, actor) {
  if (data.investmentId) {
    const investment = await db.investment.findFirst({
      where: ownerWhere(actor, { id: data.investmentId }), select: { id: true }
    })
    if (!investment) throw new Error('INVALID_INVESTMENT')
  }
  if (data.recurringBillId) {
    const bill = await db.recurringBill.findFirst({
      where: ownerWhere(actor, { id: data.recurringBillId }), select: { id: true }
    })
    if (!bill) throw new Error('INVALID_RECURRING_LINK')
  }
  if (data.creditCardId) {
    const card = await db.creditCard.findFirst({ where: { id: data.creditCardId, userId: actor.userId }, select: { id: true } })
    if (!card) throw new Error('INVALID_CREDIT_CARD')
  }
}

async function assertNoDuplicateOccurrence(db, data, actor, excludeId = null) {
  if (!data.recurringBillId || !data.recurringOccurrenceDate) return

  const existing = await db.transaction.findFirst({
    where: {
      recurringBillId: data.recurringBillId,
      userId: actor.userId,
      recurringOccurrenceDate: occurrenceDate(data),
      ...(excludeId ? { id: { not: excludeId } } : {})
    }
  })

  if (existing) throw new Error('DUPLICATE_OCCURRENCE')
}

async function syncOccurrenceFromTransaction(tx, transaction, actor) {
  if (!transaction.recurringBillId || !transaction.recurringOccurrenceDate) return

  const recurringBillId = transaction.recurringBillId
  const dueDate = transaction.recurringOccurrenceDate

  const occurrence = await tx.recurringBillOccurrence.findFirst({
    where: { recurringBillId, dueDate, recurringBill: { userId: actor.userId } }
  })

  if (!occurrence) {
    await tx.recurringBillOccurrence.create({
      data: {
        recurringBillId,
        dueDate,
        amount: transaction.amount,
        isPaid: true,
        paidAt: new Date(),
        transactionId: transaction.id
      }
    })
    return
  }

  await tx.recurringBillOccurrence.update({
    where: { id: occurrence.id },
    data: {
      isPaid: true,
      paidAt: occurrence.paidAt ?? new Date(),
      transactionId: transaction.id,
      amount: transaction.amount
    }
  })
}

function transactionData(data) {
  return {
    description: data.description,
    amount: data.amount,
    type: data.type,
    date: new Date(`${data.date}T00:00:00.000Z`),
    categoryId: data.categoryId ?? null,
    notes: data.notes ?? null,
    recurringBillId: data.recurringBillId ?? null,
    recurringOccurrenceDate: occurrenceDate(data),
    investmentId: data.investmentId ?? null,
    creditCardId: data.creditCardId ?? null
  }
}

export async function getAllTransactions(actor, pagination = null, db = prisma) {
  assertActor(actor)
  if (pagination) {
    const { page, pageSize, month, fromMonth, toMonth, type, categoryId, creditCardId, search } = pagination
    const skip = (page - 1) * pageSize
    const where = ownerWhere(actor, {
      ...(type ? { type } : {}),
      ...(categoryId ? { categoryId } : {}),
      ...(creditCardId === 'none' ? { creditCardId: null } : creditCardId ? { creditCardId } : {}),
      ...(search ? { OR: [
        { description: { contains: search, mode: 'insensitive' } },
        { notes: { contains: search, mode: 'insensitive' } },
        { category: { is: { name: { contains: search, mode: 'insensitive' } } } }
      ] } : {})
    })
    if (month || fromMonth) {
      const startMonth = month || fromMonth
      const endMonth = month || toMonth
      const [startYear, startMonthNumber] = startMonth.split('-').map(Number)
      const [endYear, endMonthNumber] = endMonth.split('-').map(Number)
      where.date = {
        gte: new Date(Date.UTC(startYear, startMonthNumber - 1, 1)),
        lt: new Date(Date.UTC(endYear, endMonthNumber, 1))
      }
    }
    const summaryWhere = month ? ownerWhere(actor, {
      date: {
        gte: new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, 1)),
        lt: new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 1))
      }
    }) : null
    // Sequencial de propósito: `db` pode ser o client de uma transação
    // interativa, e o pg não aceita queries concorrentes no mesmo client.
    const transactions = await db.transaction.findMany({
      where,
      skip,
      take: pageSize,
      orderBy: [{ date: 'desc' }, { id: 'desc' }],
      include: { category: true }
    })
    const total = await db.transaction.count({ where })
    const summaryRows = summaryWhere
      ? await db.transaction.groupBy({ by: ['type'], where: summaryWhere, _sum: { amount: true } })
      : []
    const summary = Object.fromEntries(summaryRows.map(row => [row.type, Number(row._sum.amount || 0)]))

    return {
      items: transactions.map(serializeTransaction),
      page,
      pageSize,
      total,
      totalPages: Math.ceil(total / pageSize),
      ...(month ? { summary } : {})
    }
  }

  const transactions = await db.transaction.findMany({
    where: ownerWhere(actor),
    orderBy: [{ date: 'desc' }, { id: 'desc' }],
    include: {
      category: true
    }
  })

  return transactions.map(serializeTransaction)
}

export async function getTransactionById(id, actor, db = prisma) {
  const transaction = await db.transaction.findFirst({
    where: ownerWhere(actor, { id }),
    include: {
      category: true
    }
  })

  return serializeTransaction(transaction)
}

export async function getTransactionCategoryStats(actor, db = prisma) {
  assertActor(actor)
  const grouped = await db.transaction.groupBy({
    by: ['categoryId'],
    where: ownerWhere(actor),
    _count: { _all: true },
    _sum: { amount: true }
  })
  return Object.fromEntries(grouped
    .filter(row => row.categoryId)
    .map(row => [row.categoryId, {
      count: row._count._all,
      amount: Number(row._sum.amount || 0)
    }]))
}

export async function createTransaction(data, actor, db = prisma) {
  assertActor(actor)
  if (db.transaction?.count && data.date) {
    const refDate = new Date(`${data.date}T00:00:00.000Z`)
    const monthStart = new Date(Date.UTC(refDate.getUTCFullYear(), refDate.getUTCMonth(), 1))
    const monthEnd = new Date(Date.UTC(refDate.getUTCFullYear(), refDate.getUTCMonth() + 1, 1))
    const monthlyCount = await db.transaction.count({
      where: ownerWhere(actor, { date: { gte: monthStart, lt: monthEnd } })
    })
    await enforcePlanLimit(actor, 'transactions', monthlyCount, db)
  }
  await assertCategoryForType(db, data.categoryId, data.type, actor)
  assertRecurringLink(data)
  await assertOwnedReferences(db, data, actor)

  return withSerializableRetry(async tx => {
    await assertNoDuplicateOccurrence(tx, data, actor)

    const transaction = await tx.transaction.create({
      data: { ...transactionData(data), userId: actor.userId },
      include: { category: true }
    })

    await syncOccurrenceFromTransaction(tx, transaction, actor)

    return serializeTransaction(transaction)
  }, { client: db })
}

export async function createTransactionBatch(dataList, actor, db = prisma) {
  assertActor(actor)
  if (!Array.isArray(dataList) || dataList.length < 2 || dataList.length > 120) {
    const error = new Error('INVALID_TRANSACTION_BATCH')
    error.statusCode = 400
    throw error
  }

  return withSerializableRetry(async tx => {
    const additionsByMonth = new Map()
    for (const data of dataList) {
      assertRecurringLink(data)
      await assertCategoryForType(tx, data.categoryId, data.type, actor)
      await assertOwnedReferences(tx, data, actor)
      const month = data.date.slice(0, 7)
      additionsByMonth.set(month, (additionsByMonth.get(month) || 0) + 1)
    }

    for (const [month, additions] of additionsByMonth) {
      const [year, monthNumber] = month.split('-').map(Number)
      const currentCount = await tx.transaction.count({
        where: ownerWhere(actor, {
          date: {
            gte: new Date(Date.UTC(year, monthNumber - 1, 1)),
            lt: new Date(Date.UTC(year, monthNumber, 1))
          }
        })
      })
      await enforcePlanLimit(actor, 'transactions', currentCount + additions - 1, tx)
    }

    const created = []
    for (const data of dataList) {
      await assertNoDuplicateOccurrence(tx, data, actor)
      const transaction = await tx.transaction.create({
        data: { ...transactionData(data), userId: actor.userId },
        include: { category: true }
      })
      await syncOccurrenceFromTransaction(tx, transaction, actor)
      created.push(serializeTransaction(transaction))
    }

    return created
  }, { client: db })
}

export async function updateTransaction(id, data, actor, db = prisma) {
  assertActor(actor)
  await assertCategoryForType(db, data.categoryId, data.type, actor)
  assertRecurringLink(data)
  await assertOwnedReferences(db, data, actor)

  return withSerializableRetry(async tx => {
    const current = await tx.transaction.findFirst({ where: ownerWhere(actor, { id }) })

    if (!current) {
      const error = new Error('Movimentação não encontrada.')
      error.code = 'P2025'
      throw error
    }

    // Edições parciais (ex.: trocar só o cartão na lista) omitem o vínculo
    // recorrente: nesse caso ele é preservado, não tratado como remoção.
    const effectiveData = { ...data }
    if (data.recurringBillId === undefined && data.recurringOccurrenceDate === undefined) {
      effectiveData.recurringBillId = current.recurringBillId
      effectiveData.recurringOccurrenceDate = formatDateOnly(current.recurringOccurrenceDate)
    }
    if (data.investmentId === undefined) {
      effectiveData.investmentId = current.investmentId
    }

    const currentDate = formatDateOnly(current.recurringOccurrenceDate)
    const nextDate = effectiveData.recurringOccurrenceDate ?? null
    const linkChanged =
      (current.recurringBillId ?? null) !== (effectiveData.recurringBillId ?? null) ||
      currentDate !== nextDate

    // O vínculo com a ocorrência é gerenciado pelos endpoints da conta
    // recorrente; mudá-lo por aqui dessincronizaria pagamentos e despesas.
    if (linkChanged) throw new Error('RECURRING_LINK_LOCKED')

    await assertNoDuplicateOccurrence(tx, effectiveData, actor, id)

    const transaction = await tx.transaction.update({
      where: ownerWhere(actor, { id }),
      data: transactionData(effectiveData),
      include: { category: true }
    })

    await syncOccurrenceFromTransaction(tx, transaction, actor)

    return serializeTransaction(transaction)
  }, { client: db })
}

export async function deleteTransaction(id, actor, db = prisma) {
  assertActor(actor)
  return withSerializableRetry(async tx => {
    const transaction = await tx.transaction.findFirst({
      where: ownerWhere(actor, { id })
    })

    if (!transaction) {
      const error = new Error('Movimentação não encontrada.')
      error.code = 'P2025'
      throw error
    }

    // Excluir a despesa de uma ocorrência paga também a desmarca, desde que
    // não reste outra despesa para a mesma ocorrência. O registro da
    // ocorrência é preservado (histórico), apenas perde o vínculo pago.
    if (transaction.recurringBillId && transaction.recurringOccurrenceDate) {
      const remaining = await tx.transaction.count({
        where: {
          recurringBillId: transaction.recurringBillId,
          userId: actor.userId,
          recurringOccurrenceDate: transaction.recurringOccurrenceDate,
          id: { not: id }
        }
      })

      if (remaining === 0) {
        const occurrence = await tx.recurringBillOccurrence.findFirst({
          where: {
            recurringBill: { userId: actor.userId },
            OR: [
              { transactionId: transaction.id },
              {
                recurringBillId: transaction.recurringBillId,
                dueDate: transaction.recurringOccurrenceDate
              }
            ]
          }
        })

        if (occurrence) {
          await tx.recurringBillOccurrence.update({
            where: { id: occurrence.id },
            data: {
              isPaid: false,
              paidAt: null,
              transactionId: null
            }
          })
        }
      }
    }

    return tx.transaction.delete({ where: ownerWhere(actor, { id }) })
  }, { client: db })
}
