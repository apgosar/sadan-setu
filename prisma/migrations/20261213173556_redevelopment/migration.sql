-- AlterTable
ALTER TABLE "societies" ADD COLUMN     "redevMarketRatePaise" INTEGER;

-- CreateTable
CREATE TABLE "redev_proposals" (
    "id" TEXT NOT NULL,
    "societyId" TEXT NOT NULL,
    "developerName" TEXT NOT NULL,
    "contactName" TEXT,
    "contactMobile" TEXT,
    "receivedOn" TIMESTAMP(3) NOT NULL,
    "validUntil" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'RECEIVED',
    "areaBasis" TEXT NOT NULL DEFAULT 'CARPET',
    "extraAreaMode" TEXT NOT NULL DEFAULT 'PERCENT',
    "extraAreaPercent" DOUBLE PRECISION,
    "extraAreaSqft" DOUBLE PRECISION,
    "newAreaByConfiguration" JSONB,
    "rentPerSqftPaise" INTEGER NOT NULL DEFAULT 0,
    "rentMonths" INTEGER NOT NULL DEFAULT 0,
    "rentEscalationPercent" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "corpusPerSqftPaise" INTEGER NOT NULL DEFAULT 0,
    "corpusOn" TEXT NOT NULL DEFAULT 'EXISTING',
    "shiftingPaise" INTEGER NOT NULL DEFAULT 0,
    "brokerageMonths" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "hardshipPaise" INTEGER NOT NULL DEFAULT 0,
    "commercialExtraAreaPercent" DOUBLE PRECISION,
    "commercialRentPerSqftPaise" INTEGER,
    "commercialCorpusPerSqftPaise" INTEGER,
    "parkingPerUnit" DOUBLE PRECISION,
    "constructionMonths" INTEGER,
    "delayPenaltyPaise" INTEGER,
    "bankGuaranteePaise" BIGINT,
    "amenities" TEXT,
    "notes" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "redev_proposals_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "redev_proposals_societyId_idx" ON "redev_proposals"("societyId");

-- AddForeignKey
ALTER TABLE "redev_proposals" ADD CONSTRAINT "redev_proposals_societyId_fkey" FOREIGN KEY ("societyId") REFERENCES "societies"("id") ON DELETE CASCADE ON UPDATE CASCADE;
