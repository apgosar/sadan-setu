-- DropForeignKey
ALTER TABLE "bills" DROP CONSTRAINT "bills_unitId_fkey";

-- DropForeignKey
ALTER TABLE "payments" DROP CONSTRAINT "payments_unitId_fkey";

-- DropForeignKey
ALTER TABLE "share_certificates" DROP CONSTRAINT "share_certificates_unitId_fkey";

-- AlterTable
ALTER TABLE "bill_heads" ADD COLUMN     "purpose" TEXT;

-- CreateTable
CREATE TABLE "interest_rates" (
    "id" TEXT NOT NULL,
    "societyId" TEXT NOT NULL,
    "fromDate" TIMESTAMP(3) NOT NULL,
    "ratePercent" DOUBLE PRECISION NOT NULL,
    "graceDays" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "interest_rates_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "interest_rates_societyId_fromDate_key" ON "interest_rates"("societyId", "fromDate");

-- Each society's rate so far, from the first day its dues could carry interest
INSERT INTO "interest_rates" ("id", "societyId", "fromDate", "ratePercent", "graceDays")
SELECT 'rate_' || s."id", s."id",
       date_trunc('day', LEAST(s."createdAt", COALESCE(s."openingBalanceDate", s."createdAt"), COALESCE((SELECT MIN(b."billDate") FROM "bills" b WHERE b."societyId" = s."id"), s."createdAt"))),
       s."interestRatePercent", s."interestGraceDays"
FROM "societies" s
WHERE s."interestRatePercent" > 0;

-- AlterTable
ALTER TABLE "societies" DROP COLUMN "interestGraceDays",
DROP COLUMN "interestRatePercent",
ADD COLUMN     "interestCapFrom" TIMESTAMP(3) NOT NULL DEFAULT '2026-06-22 00:00:00 +00:00';

-- AlterTable
ALTER TABLE "units" ADD COLUMN     "isActive" BOOLEAN NOT NULL DEFAULT true;

-- AddForeignKey
ALTER TABLE "share_certificates" ADD CONSTRAINT "share_certificates_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "units"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "interest_rates" ADD CONSTRAINT "interest_rates_societyId_fkey" FOREIGN KEY ("societyId") REFERENCES "societies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bills" ADD CONSTRAINT "bills_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "units"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "units"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

