-- Módulo de investimentos: operações, proventos, histórico de preços,
-- benchmarks e alocação ideal. Migração incremental e não destrutiva.

-- AlterTable: dados de mercado mais recentes (preserva o preço manual)
ALTER TABLE "Investment"
    ADD COLUMN "marketPrice" DECIMAL(20,8),
    ADD COLUMN "marketPriceAt" TIMESTAMP(3),
    ADD COLUMN "marketChange" DECIMAL(20,8),
    ADD COLUMN "marketChangePercent" DECIMAL(10,4),
    ADD COLUMN "marketVolume" DECIMAL(24,2),
    ADD COLUMN "marketSource" TEXT;

-- CreateEnum
CREATE TYPE "InvestmentOperationType" AS ENUM ('buy', 'sell', 'contribution', 'redemption', 'initial_position');

-- CreateEnum
CREATE TYPE "InvestmentIncomeType" AS ENUM ('dividend', 'jcp', 'fii_yield', 'other');

-- CreateEnum
CREATE TYPE "InvestmentIncomeStatus" AS ENUM ('pending', 'received');

-- CreateTable
CREATE TABLE "InvestmentTransaction" (
    "id" TEXT NOT NULL,
    "investmentId" TEXT NOT NULL,
    "type" "InvestmentOperationType" NOT NULL,
    "date" DATE NOT NULL,
    "quantity" DECIMAL(20,8),
    "unitPrice" DECIMAL(20,8),
    "fees" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "grossAmount" DECIMAL(12,2) NOT NULL,
    "netAmount" DECIMAL(12,2) NOT NULL,
    "notes" TEXT,
    "transactionId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InvestmentTransaction_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "InvestmentTransaction_values_check" CHECK (
        "fees" >= 0 AND "grossAmount" >= 0 AND "netAmount" >= 0
        AND ("quantity" IS NULL OR "quantity" > 0)
        AND ("unitPrice" IS NULL OR "unitPrice" > 0)
    )
);

-- CreateTable
CREATE TABLE "InvestmentIncome" (
    "id" TEXT NOT NULL,
    "investmentId" TEXT NOT NULL,
    "type" "InvestmentIncomeType" NOT NULL,
    "exDate" DATE,
    "paymentDate" DATE NOT NULL,
    "quantity" DECIMAL(20,8),
    "unitAmount" DECIMAL(20,8),
    "grossAmount" DECIMAL(12,2) NOT NULL,
    "taxes" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "netAmount" DECIMAL(12,2) NOT NULL,
    "status" "InvestmentIncomeStatus" NOT NULL DEFAULT 'received',
    "source" TEXT,
    "externalId" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InvestmentIncome_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "InvestmentIncome_values_check" CHECK (
        "grossAmount" >= 0 AND "taxes" >= 0 AND "netAmount" >= 0
        AND ("quantity" IS NULL OR "quantity" >= 0)
        AND ("unitAmount" IS NULL OR "unitAmount" >= 0)
    )
);

-- CreateTable
CREATE TABLE "InvestmentPriceHistory" (
    "id" TEXT NOT NULL,
    "investmentId" TEXT NOT NULL,
    "ticker" TEXT NOT NULL,
    "price" DECIMAL(20,8) NOT NULL,
    "change" DECIMAL(20,8),
    "changePercent" DECIMAL(10,4),
    "volume" DECIMAL(24,2),
    "source" TEXT NOT NULL DEFAULT 'brapi',
    "quotedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InvestmentPriceHistory_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "InvestmentPriceHistory_price_check" CHECK ("price" > 0)
);

-- CreateTable
CREATE TABLE "InvestmentBenchmarkHistory" (
    "id" TEXT NOT NULL,
    "benchmark" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "value" DECIMAL(20,8) NOT NULL,
    "source" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InvestmentBenchmarkHistory_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "InvestmentBenchmarkHistory_value_check" CHECK ("value" > 0)
);

-- CreateTable
CREATE TABLE "InvestmentAllocationTarget" (
    "id" TEXT NOT NULL,
    "assetClass" TEXT NOT NULL,
    "targetPercent" DECIMAL(5,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InvestmentAllocationTarget_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "InvestmentAllocationTarget_percent_check" CHECK ("targetPercent" >= 0 AND "targetPercent" <= 100)
);

-- CreateIndex
CREATE UNIQUE INDEX "InvestmentTransaction_transactionId_key" ON "InvestmentTransaction"("transactionId");
CREATE INDEX "InvestmentTransaction_investmentId_date_idx" ON "InvestmentTransaction"("investmentId", "date");
CREATE INDEX "InvestmentTransaction_type_idx" ON "InvestmentTransaction"("type");

-- CreateIndex
CREATE UNIQUE INDEX "InvestmentIncome_externalId_key" ON "InvestmentIncome"("externalId");
CREATE INDEX "InvestmentIncome_investmentId_paymentDate_idx" ON "InvestmentIncome"("investmentId", "paymentDate");
CREATE INDEX "InvestmentIncome_status_idx" ON "InvestmentIncome"("status");

-- CreateIndex
CREATE UNIQUE INDEX "InvestmentPriceHistory_investmentId_source_quotedAt_key" ON "InvestmentPriceHistory"("investmentId", "source", "quotedAt");
CREATE INDEX "InvestmentPriceHistory_investmentId_quotedAt_idx" ON "InvestmentPriceHistory"("investmentId", "quotedAt");

-- CreateIndex
CREATE UNIQUE INDEX "InvestmentBenchmarkHistory_benchmark_date_key" ON "InvestmentBenchmarkHistory"("benchmark", "date");
CREATE INDEX "InvestmentBenchmarkHistory_benchmark_date_idx" ON "InvestmentBenchmarkHistory"("benchmark", "date");

-- CreateIndex
CREATE UNIQUE INDEX "InvestmentAllocationTarget_assetClass_key" ON "InvestmentAllocationTarget"("assetClass");

-- AddForeignKey
ALTER TABLE "InvestmentTransaction" ADD CONSTRAINT "InvestmentTransaction_investmentId_fkey" FOREIGN KEY ("investmentId") REFERENCES "Investment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "InvestmentTransaction" ADD CONSTRAINT "InvestmentTransaction_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "Transaction"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "InvestmentIncome" ADD CONSTRAINT "InvestmentIncome_investmentId_fkey" FOREIGN KEY ("investmentId") REFERENCES "Investment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "InvestmentPriceHistory" ADD CONSTRAINT "InvestmentPriceHistory_investmentId_fkey" FOREIGN KEY ("investmentId") REFERENCES "Investment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill: posição inicial de cada investimento existente
INSERT INTO "InvestmentTransaction" (
    "id", "investmentId", "type", "date", "quantity", "unitPrice", "fees",
    "grossAmount", "netAmount", "notes", "createdAt", "updatedAt"
)
SELECT
    gen_random_uuid()::text,
    investment.id,
    'initial_position',
    investment."date",
    investment."quantity",
    CASE
        WHEN investment."quantity" IS NOT NULL AND investment."quantity" > 0
            THEN ROUND(investment."amount" / investment."quantity", 8)
        ELSE investment."currentPrice"
    END,
    0,
    investment."amount",
    investment."amount",
    'Posição inicial migrada da versão anterior',
    now(),
    now()
FROM "Investment" investment
WHERE investment."amount" > 0;

-- Backfill: aportes já lançados como movimentações genéricas
INSERT INTO "InvestmentTransaction" (
    "id", "investmentId", "type", "date", "quantity", "unitPrice", "fees",
    "grossAmount", "netAmount", "notes", "transactionId", "createdAt", "updatedAt"
)
SELECT
    gen_random_uuid()::text,
    transaction."investmentId",
    'contribution',
    transaction."date",
    NULL,
    NULL,
    0,
    transaction."amount",
    transaction."amount",
    transaction."notes",
    transaction.id,
    now(),
    now()
FROM "Transaction" transaction
WHERE transaction."investmentId" IS NOT NULL
  AND transaction."type" = 'investment'
  AND transaction."amount" > 0;
