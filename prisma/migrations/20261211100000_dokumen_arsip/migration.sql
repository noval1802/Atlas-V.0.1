-- AlterTable
ALTER TABLE "Dokumen" ADD COLUMN "archivedAt" TIMESTAMP(3),
ADD COLUMN "archivedByName" TEXT NOT NULL DEFAULT '';
