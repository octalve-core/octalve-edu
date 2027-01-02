-- Task 0107: a discount may wait for an administrator. Additive: every discount there is has come off its invoice already, so it is APPLIED, and the code from before this keeps working.

CREATE TYPE "DiscountStatus" AS ENUM ('APPLIED', 'PENDING', 'REJECTED');

ALTER TABLE "InvoiceDiscount"
  ADD COLUMN "status" "DiscountStatus" NOT NULL DEFAULT 'APPLIED',
  ADD COLUMN "decidedByUserId" TEXT,
  ADD COLUMN "decidedAt" TIMESTAMP(3),
  ADD COLUMN "decisionNote" TEXT;

ALTER TABLE "ProgramInvoiceDiscount"
  ADD COLUMN "status" "DiscountStatus" NOT NULL DEFAULT 'APPLIED',
  ADD COLUMN "decidedByUserId" TEXT,
  ADD COLUMN "decidedAt" TIMESTAMP(3),
  ADD COLUMN "decisionNote" TEXT;

-- One request waits for each invoice, so two cannot stack up unnoticed.
CREATE UNIQUE INDEX "InvoiceDiscount_one_waiting" ON "InvoiceDiscount" ("tenantId", "invoiceId") WHERE "status" = 'PENDING';
CREATE UNIQUE INDEX "ProgramInvoiceDiscount_one_waiting" ON "ProgramInvoiceDiscount" ("tenantId", "invoiceId") WHERE "status" = 'PENDING';
