-- Escopo de unicidades compostas por proprietário (userId).
-- Aplica @unique composto em InvestmentIncome.externalId e InvestmentAllocationTarget.assetClass,
-- adicionando userId a InvestmentAllocationTarget.

-- 1. InvestmentAllocationTarget: adiciona userId, índice e FK.
ALTER TABLE "InvestmentAllocationTarget" ADD COLUMN "userId" TEXT;

CREATE INDEX "InvestmentAllocationTarget_userId_idx"
  ON "InvestmentAllocationTarget"("userId");

ALTER TABLE "InvestmentAllocationTarget"
  ADD CONSTRAINT "InvestmentAllocationTarget_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

-- 2. InvestmentAllocationTarget: troca assetClass @unique global por @@unique([userId, assetClass]).
DROP INDEX "InvestmentAllocationTarget_assetClass_key";

CREATE UNIQUE INDEX "InvestmentAllocationTarget_userId_assetClass_key"
  ON "InvestmentAllocationTarget"("userId", "assetClass");

-- 3. InvestmentIncome: troca externalId @unique global por @@unique([investmentId, externalId]).
DROP INDEX "InvestmentIncome_externalId_key";

CREATE UNIQUE INDEX "InvestmentIncome_investmentId_externalId_key"
  ON "InvestmentIncome"("investmentId", "externalId");
