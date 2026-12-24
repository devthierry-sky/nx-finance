-- Tabela de lista de espera (waitlist) da landing page pública.
CREATE TABLE "Waitlist" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT,
    "source" TEXT NOT NULL DEFAULT 'landing',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Waitlist_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Waitlist_email_key" ON "Waitlist"("email");
CREATE INDEX "Waitlist_createdAt_idx" ON "Waitlist"("createdAt");
