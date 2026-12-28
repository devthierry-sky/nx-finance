import { prisma } from '../lib/prisma.js'
import { assertActor } from '../lib/scoping.js'
import { deleteBillingForAccount } from './billingService.js'
import { removeUserBackups } from './backupSchedulerService.js'
import { recordAuditEvent } from './auditEventService.js'
import { getStoredAttachmentKeys, removeStoredAttachmentFiles } from './transactionAttachmentService.js'

export async function deleteAccount(actor) {
  const { userId } = assertActor(actor)
  await recordAuditEvent(userId, 'account.delete_requested')
  await deleteBillingForAccount(userId)
  await removeUserBackups(userId)
  const attachmentKeys = await getStoredAttachmentKeys(userId)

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
  await removeStoredAttachmentFiles(userId, attachmentKeys)
}
