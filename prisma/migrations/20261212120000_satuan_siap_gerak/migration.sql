-- CreateTable
CREATE TABLE "SatuanSiapGerak" (
    "id" TEXT NOT NULL,
    "kotamaopsId" TEXT NOT NULL,
    "urutan" INTEGER NOT NULL,
    "satuan" TEXT NOT NULL,
    "kekuatan" INTEGER,
    "dpp" TEXT NOT NULL,
    "telepon" TEXT NOT NULL DEFAULT '',
    "lokasi" JSONB NOT NULL,
    "keterangan" TEXT NOT NULL DEFAULT '',
    "ringkasan" TEXT NOT NULL DEFAULT '',
    "sumber" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SatuanSiapGerak_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SatuanSiapGerak_kotamaopsId_urutan_idx" ON "SatuanSiapGerak"("kotamaopsId", "urutan");

-- AddForeignKey
ALTER TABLE "SatuanSiapGerak" ADD CONSTRAINT "SatuanSiapGerak_kotamaopsId_fkey" FOREIGN KEY ("kotamaopsId") REFERENCES "Kotamaops"("id") ON DELETE CASCADE ON UPDATE CASCADE;

