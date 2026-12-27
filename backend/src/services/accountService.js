import { prisma } from '../lib/prisma.js'
import { assertActor } from '../lib/scoping.js'
import { deleteBillingForAccount } from './billingService.js'

export async function deleteAccount(actor) {
  const { userId } = assertActor(actor)
  await deleteBillingForAccount(userId)

  await prisma.$transaction(async tx => {
    await tx.payment.deleteMany({ where: { userId } })
    await tx.subscription.deleteMany({ where: { userId } })
    await tx.transaction.deleteMany({ where: { userId } })
    await tx.recurringBill.deleteMany({ where: { userId } })
    await tx.budget.deleteMany({ where: { userId } })
    await tx.goal.deleteMany({ where: { userId } })
    await tx.investment.deleteMany({ where: { userId } })
    await tx.investmentAllocationTarget.deleteMany({ where: { userId } })
    await tx.category.deleteMany({ where: { userId } })
    await tx.user.delete({ where: { id: userId } })
  })
}
