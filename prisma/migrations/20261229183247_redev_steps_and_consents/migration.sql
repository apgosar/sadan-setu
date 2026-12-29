-- AlterTable
ALTER TABLE "societies" ADD COLUMN     "redevConsentPercent" INTEGER NOT NULL DEFAULT 51;

-- CreateTable
CREATE TABLE "redev_steps" (
    "id" TEXT NOT NULL,
    "societyId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'TODO',
    "dueDate" TIMESTAMP(3),
    "doneOn" TIMESTAMP(3),
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "redev_steps_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "redev_consents" (
    "id" TEXT NOT NULL,
    "societyId" TEXT NOT NULL,
    "unitId" TEXT NOT NULL,
    "vote" TEXT,
    "votedOn" TIMESTAMP(3),
    "consent" TEXT NOT NULL DEFAULT 'PENDING',
    "consentOn" TIMESTAMP(3),
    "givenBy" TEXT,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "redev_consents_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "redev_steps_societyId_key_key" ON "redev_steps"("societyId", "key");

-- CreateIndex
CREATE UNIQUE INDEX "redev_consents_unitId_key" ON "redev_consents"("unitId");

-- CreateIndex
CREATE INDEX "redev_consents_societyId_idx" ON "redev_consents"("societyId");

-- AddForeignKey
ALTER TABLE "redev_steps" ADD CONSTRAINT "redev_steps_societyId_fkey" FOREIGN KEY ("societyId") REFERENCES "societies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "redev_consents" ADD CONSTRAINT "redev_consents_societyId_fkey" FOREIGN KEY ("societyId") REFERENCES "societies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "redev_consents" ADD CONSTRAINT "redev_consents_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "units"("id") ON DELETE CASCADE ON UPDATE CASCADE;

