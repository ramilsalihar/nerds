-- AlterTable
ALTER TABLE "DemoDay" ADD COLUMN     "currentPresenterId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "DemoDay_currentPresenterId_key" ON "DemoDay"("currentPresenterId");

-- AddForeignKey
ALTER TABLE "DemoDay" ADD CONSTRAINT "DemoDay_currentPresenterId_fkey" FOREIGN KEY ("currentPresenterId") REFERENCES "DemoDayPresenter"("id") ON DELETE SET NULL ON UPDATE CASCADE;

