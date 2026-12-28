CREATE TABLE "CreditCardInvoice" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "creditCardId" TEXT NOT NULL,
  "periodStart" DATE NOT NULL,
  "periodEnd" DATE NOT NULL,
  "dueDate" DATE NOT NULL,
  "paidAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CreditCardInvoice_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CreditCardInvoice_creditCardId_periodEnd_key"
  ON "CreditCardInvoice"("creditCardId", "periodEnd");
CREATE INDEX "CreditCardInvoice_userId_dueDate_idx"
  ON "CreditCardInvoice"("userId", "dueDate");

ALTER TABLE "CreditCardInvoice" ADD CONSTRAINT "CreditCardInvoice_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CreditCardInvoice" ADD CONSTRAINT "CreditCardInvoice_creditCardId_fkey"
  FOREIGN KEY ("creditCardId") REFERENCES "CreditCard"("id") ON DELETE CASCADE ON UPDATE CASCADE;
