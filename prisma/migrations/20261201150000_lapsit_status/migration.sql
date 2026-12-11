-- CreateEnum
CREATE TYPE "LapsitStatus" AS ENUM ('DRAF', 'FINAL', 'DITOLAK');

-- CreateEnum
CREATE TYPE "LapsitSumber" AS ENUM ('MANUAL', 'HERMES');

-- AlterTable
ALTER TABLE "Lapsit" ADD COLUMN     "pesanAsli" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "status" "LapsitStatus" NOT NULL DEFAULT 'FINAL',
ADD COLUMN     "sumber" "LapsitSumber" NOT NULL DEFAULT 'MANUAL',
ADD COLUMN     "verifiedAt" TIMESTAMP(3),
ADD COLUMN     "verifierId" TEXT,
ADD COLUMN     "verifierName" TEXT NOT NULL DEFAULT '';

-- CreateIndex
CREATE INDEX "Lapsit_status_waktuKejadian_idx" ON "Lapsit"("status", "waktuKejadian");

-- AddForeignKey
ALTER TABLE "Lapsit" ADD CONSTRAINT "Lapsit_verifierId_fkey" FOREIGN KEY ("verifierId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

