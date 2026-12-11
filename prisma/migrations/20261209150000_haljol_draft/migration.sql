-- CreateEnum
CREATE TYPE "EkstraksiStatus" AS ENUM ('TIDAK', 'MENUNGGU', 'SELESAI', 'GAGAL');

-- AlterTable
ALTER TABLE "Dokumen" ADD COLUMN     "ekstraksi" "EkstraksiStatus" NOT NULL DEFAULT 'TIDAK',
ADD COLUMN     "ekstraksiInfo" TEXT NOT NULL DEFAULT '';

-- AlterTable
ALTER TABLE "Lapsit" ADD COLUMN     "dokumenId" TEXT;

-- CreateIndex
CREATE INDEX "Lapsit_dokumenId_idx" ON "Lapsit"("dokumenId");

-- AddForeignKey
ALTER TABLE "Lapsit" ADD CONSTRAINT "Lapsit_dokumenId_fkey" FOREIGN KEY ("dokumenId") REFERENCES "Dokumen"("id") ON DELETE SET NULL ON UPDATE CASCADE;

