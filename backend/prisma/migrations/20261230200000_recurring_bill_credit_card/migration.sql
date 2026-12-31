ALTER TABLE "RecurringBill" ADD COLUMN "creditCardId" TEXT;
CREATE INDEX "RecurringBill_creditCardId_idx" ON "RecurringBill"("creditCardId");
ALTER TABLE "RecurringBill" ADD CONSTRAINT "RecurringBill_creditCardId_fkey" FOREIGN KEY ("creditCardId") REFERENCES "CreditCard"("id") ON DELETE SET NULL ON UPDATE CASCADE;
