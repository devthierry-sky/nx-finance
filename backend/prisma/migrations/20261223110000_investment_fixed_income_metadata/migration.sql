-- Metadados de renda fixa (título, indexador, taxa, liquidez e vencimento).
ALTER TABLE "Investment"
    ADD COLUMN "fixedIncomeType" TEXT,
    ADD COLUMN "indexer" TEXT,
    ADD COLUMN "rate" DECIMAL(10,6),
    ADD COLUMN "remuneration" TEXT,
    ADD COLUMN "liquidity" TEXT,
    ADD COLUMN "maturityDate" DATE;

ALTER TABLE "Investment" ADD CONSTRAINT "Investment_rate_nonnegative_check"
CHECK ("rate" IS NULL OR "rate" >= 0);
