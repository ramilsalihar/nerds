-- CreateEnum
CREATE TYPE "JudgeSource" AS ENUM ('admin', 'link');

-- AlterTable
ALTER TABLE "DemoDay" ADD COLUMN     "juryCode" TEXT,
ADD COLUMN     "rubric" JSONB;

-- Backfill: 8 characters from the join-code alphabet (no 0/O, 1/I/L).
-- The reference to "DemoDay".id makes Postgres draw a fresh code per row.
UPDATE "DemoDay" SET "juryCode" = (
  SELECT string_agg(substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', floor(random() * 31)::int + 1, 1), '')
  FROM generate_series(1, 8)
  WHERE "DemoDay"."id" IS NOT NULL
);

ALTER TABLE "DemoDay" ALTER COLUMN "juryCode" SET NOT NULL;

-- AlterTable
ALTER TABLE "DemoDayJudge" ADD COLUMN     "source" "JudgeSource" NOT NULL DEFAULT 'admin';

-- AlterTable
ALTER TABLE "DemoDayScore" ADD COLUMN     "enteredByJudge" BOOLEAN NOT NULL DEFAULT false,
ALTER COLUMN "enteredById" DROP NOT NULL;

-- CreateTable
CREATE TABLE "DemoDayJudgeSession" (
    "id" TEXT NOT NULL,
    "judgeId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DemoDayJudgeSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DemoDayJudgeNote" (
    "id" TEXT NOT NULL,
    "judgeId" TEXT NOT NULL,
    "presenterId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DemoDayJudgeNote_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DemoDayJudgeSession_tokenHash_key" ON "DemoDayJudgeSession"("tokenHash");

-- CreateIndex
CREATE INDEX "DemoDayJudgeSession_judgeId_idx" ON "DemoDayJudgeSession"("judgeId");

-- CreateIndex
CREATE UNIQUE INDEX "DemoDayJudgeNote_judgeId_presenterId_key" ON "DemoDayJudgeNote"("judgeId", "presenterId");

-- CreateIndex
CREATE UNIQUE INDEX "DemoDay_juryCode_key" ON "DemoDay"("juryCode");

-- AddForeignKey
ALTER TABLE "DemoDayJudgeSession" ADD CONSTRAINT "DemoDayJudgeSession_judgeId_fkey" FOREIGN KEY ("judgeId") REFERENCES "DemoDayJudge"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DemoDayJudgeNote" ADD CONSTRAINT "DemoDayJudgeNote_judgeId_fkey" FOREIGN KEY ("judgeId") REFERENCES "DemoDayJudge"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DemoDayJudgeNote" ADD CONSTRAINT "DemoDayJudgeNote_presenterId_fkey" FOREIGN KEY ("presenterId") REFERENCES "DemoDayPresenter"("id") ON DELETE CASCADE ON UPDATE CASCADE;

