-- CreateTable
CREATE TABLE "deadlines" (
    "id" TEXT NOT NULL,
    "societyId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "basis" TEXT,
    "dueDate" TIMESTAMP(3) NOT NULL,
    "repeatMonths" INTEGER,
    "remindDays" INTEGER NOT NULL DEFAULT 30,
    "doneOn" TIMESTAMP(3),
    "doneNote" TEXT,
    "previousId" TEXT,
    "standardKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "deadlines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "letters" (
    "id" TEXT NOT NULL,
    "societyId" TEXT NOT NULL,
    "unitId" TEXT,
    "kind" TEXT NOT NULL,
    "number" TEXT,
    "letterDate" TIMESTAMP(3) NOT NULL,
    "toName" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "issuedAt" TIMESTAMP(3),
    "cancelNote" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "letters_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "meetings" (
    "id" TEXT NOT NULL,
    "societyId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "meetingDate" TIMESTAMP(3) NOT NULL,
    "startTime" TEXT NOT NULL,
    "venue" TEXT NOT NULL,
    "noticeDate" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'PLANNED',
    "membersTotal" INTEGER,
    "membersPresent" INTEGER,
    "chairedBy" TEXT,
    "minutes" TEXT,
    "adjournedFromId" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "meetings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "meeting_items" (
    "id" TEXT NOT NULL,
    "societyId" TEXT NOT NULL,
    "meetingId" TEXT NOT NULL,
    "sequence" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "details" TEXT,
    "resolution" TEXT,
    "proposedBy" TEXT,
    "secondedBy" TEXT,
    "votesFor" INTEGER,
    "votesAgainst" INTEGER,
    "result" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "meeting_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "deadlines_previousId_key" ON "deadlines"("previousId");

-- CreateIndex
CREATE INDEX "deadlines_societyId_dueDate_idx" ON "deadlines"("societyId", "dueDate");

-- CreateIndex
CREATE INDEX "letters_societyId_letterDate_idx" ON "letters"("societyId", "letterDate");

-- CreateIndex
CREATE INDEX "letters_unitId_idx" ON "letters"("unitId");

-- CreateIndex
CREATE UNIQUE INDEX "letters_societyId_number_key" ON "letters"("societyId", "number");

-- CreateIndex
CREATE UNIQUE INDEX "meetings_adjournedFromId_key" ON "meetings"("adjournedFromId");

-- CreateIndex
CREATE INDEX "meetings_societyId_meetingDate_idx" ON "meetings"("societyId", "meetingDate");

-- CreateIndex
CREATE INDEX "meeting_items_meetingId_sequence_idx" ON "meeting_items"("meetingId", "sequence");

-- CreateIndex
CREATE INDEX "meeting_items_societyId_idx" ON "meeting_items"("societyId");

-- AddForeignKey
ALTER TABLE "deadlines" ADD CONSTRAINT "deadlines_societyId_fkey" FOREIGN KEY ("societyId") REFERENCES "societies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "letters" ADD CONSTRAINT "letters_societyId_fkey" FOREIGN KEY ("societyId") REFERENCES "societies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "letters" ADD CONSTRAINT "letters_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "units"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meetings" ADD CONSTRAINT "meetings_societyId_fkey" FOREIGN KEY ("societyId") REFERENCES "societies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meeting_items" ADD CONSTRAINT "meeting_items_societyId_fkey" FOREIGN KEY ("societyId") REFERENCES "societies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meeting_items" ADD CONSTRAINT "meeting_items_meetingId_fkey" FOREIGN KEY ("meetingId") REFERENCES "meetings"("id") ON DELETE CASCADE ON UPDATE CASCADE;
