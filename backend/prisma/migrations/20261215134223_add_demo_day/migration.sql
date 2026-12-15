-- CreateEnum
CREATE TYPE "DemoDayStatus" AS ENUM ('draft', 'published', 'voting_open', 'voting_closed', 'results_published');

-- CreateEnum
CREATE TYPE "DemoDayAwardKind" AS ENUM ('jury_first', 'jury_second', 'jury_third', 'viewers_choice');

-- CreateTable
CREATE TABLE "DemoDay" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "location" TEXT,
    "description" TEXT,
    "status" "DemoDayStatus" NOT NULL DEFAULT 'draft',
    "joinCode" TEXT NOT NULL,
    "maxLikesPerViewer" INTEGER NOT NULL DEFAULT 3,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DemoDay_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DemoDayPresenter" (
    "id" TEXT NOT NULL,
    "demoDayId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "photoUrl" TEXT,
    "pitchNote" TEXT,

    CONSTRAINT "DemoDayPresenter_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DemoDayPresenterStudent" (
    "presenterId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,

    CONSTRAINT "DemoDayPresenterStudent_pkey" PRIMARY KEY ("presenterId","studentId")
);

-- CreateTable
CREATE TABLE "DemoDayViewer" (
    "id" TEXT NOT NULL,
    "demoDayId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DemoDayViewer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DemoDayLike" (
    "id" TEXT NOT NULL,
    "viewerId" TEXT NOT NULL,
    "presenterId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DemoDayLike_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DemoDayCriterion" (
    "id" TEXT NOT NULL,
    "demoDayId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "weight" INTEGER NOT NULL,
    "maxScore" INTEGER NOT NULL DEFAULT 10,
    "position" INTEGER NOT NULL,

    CONSTRAINT "DemoDayCriterion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DemoDayJudge" (
    "id" TEXT NOT NULL,
    "demoDayId" TEXT NOT NULL,
    "name" TEXT NOT NULL,

    CONSTRAINT "DemoDayJudge_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DemoDayScore" (
    "id" TEXT NOT NULL,
    "presenterId" TEXT NOT NULL,
    "judgeId" TEXT NOT NULL,
    "criterionId" TEXT NOT NULL,
    "value" DECIMAL(5,2) NOT NULL,
    "note" TEXT,
    "enteredById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DemoDayScore_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DemoDayAward" (
    "id" TEXT NOT NULL,
    "demoDayId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "kind" "DemoDayAwardKind" NOT NULL,
    "points" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DemoDayAward_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DemoDay_joinCode_key" ON "DemoDay"("joinCode");

-- CreateIndex
CREATE UNIQUE INDEX "DemoDayPresenter_demoDayId_projectId_key" ON "DemoDayPresenter"("demoDayId", "projectId");

-- CreateIndex
CREATE UNIQUE INDEX "DemoDayPresenter_demoDayId_position_key" ON "DemoDayPresenter"("demoDayId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "DemoDayViewer_tokenHash_key" ON "DemoDayViewer"("tokenHash");

-- CreateIndex
CREATE UNIQUE INDEX "DemoDayLike_viewerId_presenterId_key" ON "DemoDayLike"("viewerId", "presenterId");

-- CreateIndex
CREATE UNIQUE INDEX "DemoDayCriterion_demoDayId_name_key" ON "DemoDayCriterion"("demoDayId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "DemoDayJudge_demoDayId_name_key" ON "DemoDayJudge"("demoDayId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "DemoDayScore_presenterId_judgeId_criterionId_key" ON "DemoDayScore"("presenterId", "judgeId", "criterionId");

-- CreateIndex
CREATE UNIQUE INDEX "DemoDayAward_demoDayId_kind_projectId_key" ON "DemoDayAward"("demoDayId", "kind", "projectId");

-- AddForeignKey
ALTER TABLE "DemoDayPresenter" ADD CONSTRAINT "DemoDayPresenter_demoDayId_fkey" FOREIGN KEY ("demoDayId") REFERENCES "DemoDay"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DemoDayPresenter" ADD CONSTRAINT "DemoDayPresenter_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DemoDayPresenterStudent" ADD CONSTRAINT "DemoDayPresenterStudent_presenterId_fkey" FOREIGN KEY ("presenterId") REFERENCES "DemoDayPresenter"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DemoDayPresenterStudent" ADD CONSTRAINT "DemoDayPresenterStudent_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DemoDayViewer" ADD CONSTRAINT "DemoDayViewer_demoDayId_fkey" FOREIGN KEY ("demoDayId") REFERENCES "DemoDay"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DemoDayLike" ADD CONSTRAINT "DemoDayLike_viewerId_fkey" FOREIGN KEY ("viewerId") REFERENCES "DemoDayViewer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DemoDayLike" ADD CONSTRAINT "DemoDayLike_presenterId_fkey" FOREIGN KEY ("presenterId") REFERENCES "DemoDayPresenter"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DemoDayCriterion" ADD CONSTRAINT "DemoDayCriterion_demoDayId_fkey" FOREIGN KEY ("demoDayId") REFERENCES "DemoDay"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DemoDayJudge" ADD CONSTRAINT "DemoDayJudge_demoDayId_fkey" FOREIGN KEY ("demoDayId") REFERENCES "DemoDay"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DemoDayScore" ADD CONSTRAINT "DemoDayScore_presenterId_fkey" FOREIGN KEY ("presenterId") REFERENCES "DemoDayPresenter"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DemoDayScore" ADD CONSTRAINT "DemoDayScore_judgeId_fkey" FOREIGN KEY ("judgeId") REFERENCES "DemoDayJudge"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DemoDayScore" ADD CONSTRAINT "DemoDayScore_criterionId_fkey" FOREIGN KEY ("criterionId") REFERENCES "DemoDayCriterion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DemoDayAward" ADD CONSTRAINT "DemoDayAward_demoDayId_fkey" FOREIGN KEY ("demoDayId") REFERENCES "DemoDay"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DemoDayAward" ADD CONSTRAINT "DemoDayAward_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
