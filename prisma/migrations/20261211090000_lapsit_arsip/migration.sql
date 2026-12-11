-- AlterEnum
ALTER TYPE "LapsitStatus" ADD VALUE 'ARSIP';

-- AlterTable
ALTER TABLE "Lapsit" ADD COLUMN "archivedAt" TIMESTAMP(3),
ADD COLUMN "archivedByName" TEXT NOT NULL DEFAULT '';
