ALTER TABLE "Transaction" ADD COLUMN "creditCardId" TEXT;
CREATE INDEX "Transaction_creditCardId_idx" ON "Transaction"("creditCardId");
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_creditCardId_fkey" FOREIGN KEY ("creditCardId") REFERENCES "CreditCard"("id") ON DELETE SET NULL ON UPDATE CASCADE;
