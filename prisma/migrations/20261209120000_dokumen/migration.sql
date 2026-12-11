-- CreateEnum
CREATE TYPE "DokumenStatus" AS ENUM ('TERBACA', 'SEBAGIAN', 'TIDAK_TERBACA', 'TERENKRIPSI', 'RUSAK', 'BELUM_DIPERIKSA');

-- CreateEnum
CREATE TYPE "DokumenKanal" AS ENUM ('WHATSAPP', 'WEB');

-- CreateTable
CREATE TABLE "Dokumen" (
    "id" TEXT NOT NULL,
    "sha256" TEXT NOT NULL,
    "namaAsli" TEXT NOT NULL,
    "ukuran" INTEGER NOT NULL,
    "halaman" INTEGER,
    "halamanTanpaTeks" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "status" "DokumenStatus" NOT NULL,
    "kanal" "DokumenKanal" NOT NULL,
    "pengunggahId" TEXT,
    "pengunggahName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Dokumen_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Dokumen_sha256_key" ON "Dokumen"("sha256");

-- CreateIndex
CREATE INDEX "Dokumen_createdAt_idx" ON "Dokumen"("createdAt");

-- CreateIndex
CREATE INDEX "Dokumen_pengunggahId_idx" ON "Dokumen"("pengunggahId");

-- AddForeignKey
ALTER TABLE "Dokumen" ADD CONSTRAINT "Dokumen_pengunggahId_fkey" FOREIGN KEY ("pengunggahId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

