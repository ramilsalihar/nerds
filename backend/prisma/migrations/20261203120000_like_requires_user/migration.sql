-- AlterTable
ALTER TABLE "Like" ADD COLUMN     "userId" TEXT,
ALTER COLUMN "viewerToken" DROP NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "Like_projectId_userId_key" ON "Like"("projectId", "userId");

-- AddForeignKey
ALTER TABLE "Like" ADD CONSTRAINT "Like_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
