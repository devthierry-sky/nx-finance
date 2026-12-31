import { prisma } from '../lib/prisma.js'
import { formatDateOnly as formatDate } from '../lib/dates.js'
import { withSerializableRetry } from '../lib/prismaTransactions.js'
import { assertActor, ownerWhere, parentOwnerWhere, assertOwnedResource } from '../lib/scoping.js'
import { logger } from '../lib/logger.js'

const toDate = value => new Date(`${value}T00:00:00.000Z`)

function localToday() {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date())
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]))
  return `${values.year}-${values.month}-${values.day}`
}

export function isBillDueOnDate(bill, today) {
  const start = formatDate(bill.startDate)
  const end = formatDate(bill.endDate)
  if (today < start || (end && today > end)) return false
  const startDate = new Date(`${start}T00:00:00.000Z`)
  const currentDate = new Date(`${today}T00:00:00.000Z`)
  const dayDiff = Math.round((currentDate - startDate) / 86400000)
  if (bill.frequency === 'weekly' || bill.frequency === 'biweekly') {
    const intervalDays = bill.frequency === 'weekly' ? 7 : 14
    const startMonthDay = startDate.getUTCDate()
    const currentMonthDay = currentDate.getUTCDate()
    const dayInterval = Math.abs(currentMonthDay - startMonthDay)
    const startMonthLastDay = new Date(Date.UTC(startDate.getUTCFullYear(), startDate.getUTCMonth() + 1, 0)).getUTCDate()
    const currentMonthLastDay = new Date(Date.UTC(currentDate.getUTCFullYear(), currentDate.getUTCMonth() + 1, 0)).getUTCDate()
    const monthEndAligned = startMonthDay === startMonthLastDay && currentMonthDay === currentMonthLastDay
    return dayDiff % intervalDays === 0 || (monthEndAligned && dayInterval <= intervalDays)
  }
  const [year, month] = today.split('-').map(Number)
  const [startYear, startMonth] = start.split('-').map(Number)
  const monthDiff = (year - startYear) * 12 + month - startMonth
  const interval = { monthly: 1, quarterly: 3, semiannual: 6, yearly: 12 }[bill.frequency]
  if (!interval || monthDiff < 0 || monthDiff % interval !== 0) return false
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate()
  const startDueDay = Math.min(Number(bill.dueDay), new Date(Date.UTC(startYear, startMonth, 0)).getUTCDate())
  return Number(today.slice(8, 10)) === Math.min(startDueDay, lastDay)
}

export async function processAutomaticRecurringBills(today = localToday(), { db = prisma } = {}) {
  const bills = await db.recurringBill.findMany({
    where: { OR: [{ autoCreate: true }, { creditCardId: { not: null } }] },
    select: { id: true, userId: true, frequency: true, startDate: true, endDate: true, dueDay: true, creditCardId: true }
  })
  let created = 0
  for (const bill of bills) {
    if (!bill.userId || !isBillDueOnDate(bill, today)) continue
    try {
      // Conta recorrente no cartão não fica pendente para "marcar como paga":
      // no vencimento a despesa já nasce lançada no cartão (e cai na fatura).
      const result = bill.creditCardId
        ? await createAutomaticCardExpense({ userId: bill.userId }, bill.id, today, db)
        : await createPendingOccurrence({ userId: bill.userId }, bill.id, today, db)
      if (result.created) created += 1
    } catch (error) {
      logger.error({ err: error, recurringBillId: bill.id, dueDate: today }, 'Automatic recurring occurrence failed')
    }
  }
  return { created, checked: bills.length, date: today }
}

async function createAutomaticCardExpense(actor, id, date, db = prisma) {
  assertActor(actor)

  return withSerializableRetry(async tx => {
    const bill = await assertOwnedResource(tx, 'recurringBill', id, actor)
    validateOccurrenceDate(bill, date)

    const occurrence = await getOrCreateOccurrence(tx, actor, bill, date)
    let transaction = await findLinkedTransaction(tx, actor, occurrence, id, date)

    if (transaction && occurrence.isPaid) {
      return { created: false, occurrence, transaction }
    }

    let created = false
    if (!transaction) {
      const amount = Number(occurrence.amount) > 0
        ? Number(occurrence.amount)
        : Number(bill.amount)

      transaction = await tx.transaction.create({
        data: {
          userId: actor.userId,
          description: bill.description,
          amount,
          type: 'expense',
          date: toDate(date),
          categoryId: bill.categoryId,
          recurringBillId: bill.id,
          recurringOccurrenceDate: toDate(date),
          creditCardId: bill.creditCardId ?? null
        }
      })
      created = true
    } else if (bill.creditCardId && transaction.creditCardId !== bill.creditCardId) {
      transaction = await tx.transaction.update({
        where: ownerWhere(actor, { id: transaction.id }),
        data: { creditCardId: bill.creditCardId }
      })
    }

    const updatedOccurrence = await tx.recurringBillOccurrence.update({
      where: { id: occurrence.id },
      data: {
        isPaid: true,
        paidAt: occurrence.paidAt ?? new Date(),
        transactionId: transaction.id,
        amount: Number(transaction.amount)
      }
    })

    return { created, occurrence: updatedOccurrence, transaction }
  }, { retryOn: ['P2034', 'P2002'], client: db })
}

function serializeTransaction(transaction) {
  return {
    ...transaction,
    amount: Number(transaction.amount),
    date: formatDate(transaction.date),
    recurringOccurrenceDate: formatDate(transaction.recurringOccurrenceDate)
  }
}

function serializeOccurrence(occurrence) {
  return {
    id: occurrence.id,
    recurringBillId: occurrence.recurringBillId,
    dueDate: formatDate(occurrence.dueDate),
    amount: Number(occurrence.amount),
    isPaid: occurrence.isPaid,
    paidAt: occurrence.paidAt,
    transactionId: occurrence.transactionId
  }
}

function serializeBill(bill) {
  const occurrences = (bill.occurrences ?? []).map(serializeOccurrence)

  const paidOccurrences = occurrences
    .filter(occurrence => occurrence.isPaid)
    .map(occurrence => occurrence.dueDate)
    .sort()
  const occurrenceAmounts = Object.fromEntries(
    occurrences.map(occurrence => [occurrence.dueDate, occurrence.amount])
  )

  return {
    ...bill,
    amount: Number(bill.amount),
    startDate: formatDate(bill.startDate),
    endDate: formatDate(bill.endDate),
    occurrences,
    paidOccurrences,
    occurrenceAmounts,
    transactions: bill.transactions?.map(serializeTransaction) ?? []
  }
}

async function validateCategory(actor, categoryId) {
  if (!categoryId) return

  const category = await assertOwnedResource(prisma, 'category', categoryId, actor)
  if (category.type !== 'expense') {
    throw new Error('INVALID_CATEGORY')
  }
}

async function validateCreditCard(actor, creditCardId) {
  if (!creditCardId) return

  const card = await prisma.creditCard.findFirst({
    where: { id: creditCardId, userId: actor.userId },
    select: { id: true }
  })
  if (!card) throw new Error('INVALID_CREDIT_CARD')
}

const billInclude = {
  category: true,
  transactions: {
    orderBy: { date: 'desc' }
  },
  occurrences: {
    orderBy: { dueDate: 'asc' }
  }
}

// Listar contas recorrentes do actor
export async function getAllRecurringBills(actor) {
  assertActor(actor)
  const bills = await prisma.recurringBill.findMany({
    where: ownerWhere(actor),
    orderBy: { createdAt: 'desc' },
    include: billInclude
  })

  return bills.map(serializeBill)
}

// Buscar conta recorrente por ID do actor
export async function getRecurringBillById(actor, id) {
  assertActor(actor)
  const bill = await assertOwnedResource(prisma, 'recurringBill', id, actor, {
    include: billInclude
  })

  return serializeBill(bill)
}

// Criar conta recorrente do actor
export async function createRecurringBill(actor, data) {
  const { userId } = assertActor(actor)
  await validateCategory(actor, data.categoryId)
  await validateCreditCard(actor, data.creditCardId)

  const bill = await prisma.recurringBill.create({
    data: {
      userId,
      description: data.description,
      amount: data.amount,
      amountMode: data.amountMode,
      categoryId: data.categoryId ?? null,
      creditCardId: data.creditCardId ?? null,
      dueDay: data.dueDay,
      frequency: data.frequency,
      startDate: toDate(data.startDate),
      endDate: data.endDate ? toDate(data.endDate) : null,
      legacyStatusMigrated: data.legacyStatusMigrated ?? false,
      // No cartão a despesa é lançada automaticamente no vencimento.
      autoCreate: data.creditCardId ? true : (data.autoCreate ?? false)
    },
    include: billInclude
  })

  return serializeBill(bill)
}

// Atualizar conta recorrente do actor
export async function updateRecurringBill(actor, id, data) {
  const { userId } = assertActor(actor)
  await validateCategory(actor, data.categoryId)
  await validateCreditCard(actor, data.creditCardId)

  return withSerializableRetry(async tx => {
    const current = await assertOwnedResource(tx, 'recurringBill', id, actor)

    // Ao voltar para valor fixo, overrides de ocorrências não pagas deixam de
    // fazer sentido; as pagas permanecem para preservar o histórico.
    if (current.amountMode === 'variable' && data.amountMode === 'fixed') {
      await tx.recurringBillOccurrence.deleteMany({
        where: parentOwnerWhere(actor, 'recurringBill', {
          recurringBillId: id,
          isPaid: false,
          transactionId: null
        })
      })
    }

    const bill = await tx.recurringBill.update({
      where: ownerWhere(actor, { id }),
      data: {
        description: data.description,
        amount: data.amount,
        amountMode: data.amountMode,
        categoryId: data.categoryId ?? null,
        creditCardId: data.creditCardId === undefined ? current.creditCardId : data.creditCardId,
        dueDay: data.dueDay,
        frequency: data.frequency,
        startDate: toDate(data.startDate),
        endDate: data.endDate ? toDate(data.endDate) : null,
        legacyStatusMigrated:
          data.legacyStatusMigrated ?? current.legacyStatusMigrated,
        autoCreate: data.creditCardId
          ? true
          : (data.autoCreate ?? current.autoCreate)
      },
      include: billInclude
    })

    return serializeBill(bill)
  })
}

// Excluir conta recorrente do actor
export async function deleteRecurringBill(actor, id) {
  assertActor(actor)

  return withSerializableRetry(async tx => {
    // Valida ownership antes de qualquer mutação
    await assertOwnedResource(tx, 'recurringBill', id, actor)

    // Limpa o par de metadados antes da exclusão: a FK usa SET NULL apenas no
    // billId, e a CHECK exige que billId e data sejam ambos nulos ou preenchidos.
    await tx.transaction.updateMany({
      where: parentOwnerWhere(actor, 'recurringBill', { recurringBillId: id }),
      data: { recurringBillId: null, recurringOccurrenceDate: null }
    })

    await tx.recurringBill.delete({
      where: ownerWhere(actor, { id })
    })

    return { message: 'Conta recorrente excluída com sucesso.' }
  })
}

function validateOccurrenceDate(bill, date) {
  if (date < formatDate(bill.startDate)) {
    throw new Error('INVALID_OCCURRENCE_DATE')
  }

  if (bill.endDate && date > formatDate(bill.endDate)) {
    throw new Error('INVALID_OCCURRENCE_DATE')
  }
}

async function getOrCreateOccurrence(tx, actor, bill, date) {
  const dueDate = toDate(date)
  const where = {
    recurringBillId_dueDate: {
      recurringBillId: bill.id,
      dueDate
    }
  }

  const existing = await tx.recurringBillOccurrence.findUnique({ where })
  if (existing) return existing

  return tx.recurringBillOccurrence.create({
    data: {
      recurringBillId: bill.id,
      dueDate,
      amount: bill.amount
    }
  })
}

async function createPendingOccurrence(actor, id, date, db = prisma) {
  assertActor(actor)

  return withSerializableRetry(async tx => {
    const bill = await assertOwnedResource(tx, 'recurringBill', id, actor)
    validateOccurrenceDate(bill, date)

    const dueDate = toDate(date)
    const existing = await tx.recurringBillOccurrence.findUnique({
      where: {
        recurringBillId_dueDate: {
          recurringBillId: id,
          dueDate
        }
      }
    })
    if (existing) return { created: false, occurrence: existing }

    const occurrence = await tx.recurringBillOccurrence.create({
      data: {
        recurringBillId: bill.id,
        dueDate,
        amount: bill.amount
      }
    })

    return { created: true, occurrence }
  }, { retryOn: ['P2034', 'P2002'], client: db })
}

async function findLinkedTransaction(tx, actor, occurrence, billId, date) {
  if (occurrence?.transactionId) {
    const linked = await tx.transaction.findFirst({
      where: ownerWhere(actor, { id: occurrence.transactionId })
    })
    if (linked) return linked
  }

  return tx.transaction.findFirst({
    where: ownerWhere(actor, {
      recurringBillId: billId,
      recurringOccurrenceDate: toDate(date)
    })
  })
}

// Marcar ocorrência como paga do actor
export async function markOccurrencePaid(actor, id, date) {
  assertActor(actor)

  return withSerializableRetry(async tx => {
    const bill = await assertOwnedResource(tx, 'recurringBill', id, actor)

    validateOccurrenceDate(bill, date)

    const occurrence = await getOrCreateOccurrence(tx, actor, bill, date)
    let transaction = await findLinkedTransaction(tx, actor, occurrence, id, date)
    const alreadyPaid = occurrence.isPaid && Boolean(transaction)
    let created = false

    if (!transaction) {
      const amount = Number(occurrence.amount) > 0
        ? Number(occurrence.amount)
        : Number(bill.amount)

      transaction = await tx.transaction.create({
        data: {
          userId: actor.userId,
          description: bill.description,
          amount,
          type: 'expense',
          date: toDate(date),
          categoryId: bill.categoryId,
          recurringBillId: bill.id,
          recurringOccurrenceDate: toDate(date),
          creditCardId: bill.creditCardId ?? null
        }
      })
      created = true
    }

    await tx.recurringBillOccurrence.update({
      where: { id: occurrence.id },
      data: {
        isPaid: true,
        paidAt: occurrence.paidAt ?? new Date(),
        transactionId: transaction.id,
        amount: Number(transaction.amount)
      }
    })

    return {
      message: alreadyPaid
        ? 'Esta ocorrência já está paga.'
        : created
          ? 'Ocorrência marcada como paga.'
          : 'Ocorrência marcada como paga; despesa existente reutilizada.',
      alreadyPaid,
      created,
      transaction: serializeTransaction(transaction)
    }
  }, { retryOn: ['P2034', 'P2002'] })
}

// Marcar ocorrência como não paga do actor
export async function markOccurrenceUnpaid(actor, id, date) {
  assertActor(actor)

  return withSerializableRetry(async tx => {
    const bill = await assertOwnedResource(tx, 'recurringBill', id, actor)

    validateOccurrenceDate(bill, date)

    const occurrence = await tx.recurringBillOccurrence.findUnique({
      where: {
        recurringBillId_dueDate: {
          recurringBillId: id,
          dueDate: toDate(date)
        }
      }
    })

    const transaction = await findLinkedTransaction(tx, actor, occurrence, id, date)
    let removed = false

    if (transaction && transaction.type === 'expense') {
      await tx.transaction.delete({
        where: ownerWhere(actor, { id: transaction.id })
      })
      removed = true
    }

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

    return {
      message: transaction && !removed
        ? 'Ocorrência desmarcada; a movimentação não-despesa foi preservada.'
        : 'Ocorrência marcada como pendente.',
      removed
    }
  })
}

// Atualizar valor da ocorrência do actor
export async function setOccurrenceAmount(actor, id, date, amount) {
  assertActor(actor)

  return withSerializableRetry(async tx => {
    const bill = await assertOwnedResource(tx, 'recurringBill', id, actor)

    validateOccurrenceDate(bill, date)

    if (bill.amountMode !== 'variable') {
      throw new Error('BILL_NOT_VARIABLE')
    }

    const numericAmount = Math.round(Number(amount) * 100) / 100
    const occurrence = await getOrCreateOccurrence(tx, actor, bill, date)

    await tx.recurringBillOccurrence.update({
      where: { id: occurrence.id },
      data: { amount: numericAmount }
    })

    const transaction = await findLinkedTransaction(tx, actor, occurrence, id, date)

    if (transaction) {
      await tx.transaction.update({
        where: ownerWhere(actor, { id: transaction.id }),
        data: { amount: numericAmount }
      })
    }

    return {
      message: transaction
        ? 'Valor da ocorrência atualizado e despesa vinculada ajustada.'
        : 'Valor da ocorrência atualizado.',
      amount: numericAmount,
      transaction: transaction
        ? serializeTransaction({ ...transaction, amount: numericAmount })
        : null,
      transactionUpdated: Boolean(transaction)
    }
  }, { retryOn: ['P2034', 'P2002'] })
}
