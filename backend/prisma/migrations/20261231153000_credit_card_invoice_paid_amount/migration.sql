ALTER TABLE "CreditCardInvoice"
ADD COLUMN "paidAmount" DECIMAL(12, 2);

UPDATE "CreditCardInvoice" AS invoice
SET "paidAmount" = COALESCE((
  SELECT SUM(tx.amount)
  FROM "Transaction" AS tx
  WHERE tx."userId" = invoice."userId"
    AND tx."creditCardId" = invoice."creditCardId"
    AND tx.type = 'expense'
    AND tx."date" >= invoice."periodStart"
    AND tx."date" <= invoice."periodEnd"
), 0.00)
WHERE invoice."paidAt" IS NOT NULL;
