-- AlterTable
ALTER TABLE "societies" ADD COLUMN     "billDueDays" INTEGER NOT NULL DEFAULT 15,
ADD COLUMN     "billNote" TEXT,
ADD COLUMN     "billPrefix" TEXT NOT NULL DEFAULT 'B',
ADD COLUMN     "billingCycle" TEXT NOT NULL DEFAULT 'MONTHLY',
ADD COLUMN     "interestGraceDays" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "interestRatePercent" DOUBLE PRECISION NOT NULL DEFAULT 21,
ADD COLUMN     "openingBalanceDate" TIMESTAMP(3),
ADD COLUMN     "receiptPrefix" TEXT NOT NULL DEFAULT 'R',
ADD COLUMN     "roundBills" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "bill_heads" (
    "id" TEXT NOT NULL,
    "societyId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "ratePaise" INTEGER,
    "areaBasis" TEXT,
    "rates" JSONB,
    "percent" DOUBLE PRECISION,
    "baseHeadIds" TEXT[],
    "categories" TEXT[],
    "onlyTenanted" BOOLEAN NOT NULL DEFAULT false,
    "sequence" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "bill_heads_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bill_runs" (
    "id" TEXT NOT NULL,
    "societyId" TEXT NOT NULL,
    "periodStart" TIMESTAMP(3) NOT NULL,
    "periodEnd" TIMESTAMP(3) NOT NULL,
    "label" TEXT NOT NULL,
    "billDate" TIMESTAMP(3) NOT NULL,
    "dueDate" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "issuedAt" TIMESTAMP(3),
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "bill_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bills" (
    "id" TEXT NOT NULL,
    "societyId" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "unitId" TEXT NOT NULL,
    "number" TEXT,
    "billDate" TIMESTAMP(3) NOT NULL,
    "dueDate" TIMESTAMP(3) NOT NULL,
    "chargesPaise" INTEGER NOT NULL DEFAULT 0,
    "interestPaise" INTEGER NOT NULL DEFAULT 0,
    "previousBalancePaise" INTEGER NOT NULL DEFAULT 0,
    "totalDuePaise" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "billedToName" TEXT,
    "billedToMobile" TEXT,
    "sendStatus" TEXT NOT NULL DEFAULT 'NOT_SENT',
    "sentAt" TIMESTAMP(3),
    "sendError" TEXT,
    "cancelledReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "bills_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bill_lines" (
    "id" TEXT NOT NULL,
    "societyId" TEXT NOT NULL,
    "billId" TEXT NOT NULL,
    "headId" TEXT,
    "name" TEXT NOT NULL,
    "amountPaise" INTEGER NOT NULL,
    "basis" TEXT,
    "sequence" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "bill_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payments" (
    "id" TEXT NOT NULL,
    "societyId" TEXT NOT NULL,
    "unitId" TEXT NOT NULL,
    "amountPaise" INTEGER NOT NULL,
    "paidOn" TIMESTAMP(3) NOT NULL,
    "mode" TEXT NOT NULL,
    "reference" TEXT,
    "bankName" TEXT,
    "payerName" TEXT,
    "chequeDate" TIMESTAMP(3),
    "proofKey" TEXT,
    "proofMimeType" TEXT,
    "reading" JSONB,
    "receiptNo" TEXT,
    "status" TEXT NOT NULL DEFAULT 'RECORDED',
    "statusDate" TIMESTAMP(3),
    "statusReason" TEXT,
    "receiptSentAt" TIMESTAMP(3),
    "notes" TEXT,
    "enteredById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "payments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "bill_heads_societyId_idx" ON "bill_heads"("societyId");

-- CreateIndex
CREATE INDEX "bill_runs_societyId_idx" ON "bill_runs"("societyId");

-- CreateIndex
CREATE UNIQUE INDEX "bill_runs_societyId_periodStart_key" ON "bill_runs"("societyId", "periodStart");

-- CreateIndex
CREATE INDEX "bills_societyId_status_idx" ON "bills"("societyId", "status");

-- CreateIndex
CREATE INDEX "bills_unitId_idx" ON "bills"("unitId");

-- CreateIndex
CREATE UNIQUE INDEX "bills_runId_unitId_key" ON "bills"("runId", "unitId");

-- CreateIndex
CREATE UNIQUE INDEX "bills_societyId_number_key" ON "bills"("societyId", "number");

-- CreateIndex
CREATE INDEX "bill_lines_billId_idx" ON "bill_lines"("billId");

-- CreateIndex
CREATE INDEX "bill_lines_societyId_idx" ON "bill_lines"("societyId");

-- CreateIndex
CREATE INDEX "payments_societyId_paidOn_idx" ON "payments"("societyId", "paidOn");

-- CreateIndex
CREATE INDEX "payments_unitId_idx" ON "payments"("unitId");

-- CreateIndex
CREATE INDEX "payments_societyId_reference_idx" ON "payments"("societyId", "reference");

-- CreateIndex
CREATE UNIQUE INDEX "payments_societyId_receiptNo_key" ON "payments"("societyId", "receiptNo");

-- AddForeignKey
ALTER TABLE "bill_heads" ADD CONSTRAINT "bill_heads_societyId_fkey" FOREIGN KEY ("societyId") REFERENCES "societies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bill_runs" ADD CONSTRAINT "bill_runs_societyId_fkey" FOREIGN KEY ("societyId") REFERENCES "societies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bills" ADD CONSTRAINT "bills_societyId_fkey" FOREIGN KEY ("societyId") REFERENCES "societies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bills" ADD CONSTRAINT "bills_runId_fkey" FOREIGN KEY ("runId") REFERENCES "bill_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bills" ADD CONSTRAINT "bills_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "units"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bill_lines" ADD CONSTRAINT "bill_lines_societyId_fkey" FOREIGN KEY ("societyId") REFERENCES "societies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bill_lines" ADD CONSTRAINT "bill_lines_billId_fkey" FOREIGN KEY ("billId") REFERENCES "bills"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bill_lines" ADD CONSTRAINT "bill_lines_headId_fkey" FOREIGN KEY ("headId") REFERENCES "bill_heads"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_societyId_fkey" FOREIGN KEY ("societyId") REFERENCES "societies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "units"("id") ON DELETE CASCADE ON UPDATE CASCADE;
