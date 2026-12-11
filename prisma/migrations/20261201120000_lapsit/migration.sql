-- CreateTable
CREATE TABLE "Lapsit" (
    "id" TEXT NOT NULL,
    "clientKey" TEXT NOT NULL,
    "kotamaopsId" TEXT,
    "kotamaopsCode" TEXT NOT NULL,
    "kotamaopsName" TEXT NOT NULL,
    "reporterId" TEXT,
    "reporterName" TEXT NOT NULL,
    "waktuPembuatan" TIMESTAMP(3) NOT NULL,
    "zonaPembuatan" TEXT NOT NULL,
    "waktuKejadian" TIMESTAMP(3) NOT NULL,
    "zonaKejadian" TEXT NOT NULL,
    "tempat" TEXT NOT NULL,
    "jenisKejadian" TEXT NOT NULL,
    "motif" TEXT NOT NULL,
    "ketPelaku" TEXT NOT NULL DEFAULT '',
    "sasaran" TEXT NOT NULL DEFAULT '',
    "kerugian" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Lapsit_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Lapsit_clientKey_key" ON "Lapsit"("clientKey");

-- CreateIndex
CREATE INDEX "Lapsit_kotamaopsId_waktuKejadian_idx" ON "Lapsit"("kotamaopsId", "waktuKejadian");

-- CreateIndex
CREATE INDEX "Lapsit_waktuKejadian_idx" ON "Lapsit"("waktuKejadian");

-- AddForeignKey
ALTER TABLE "Lapsit" ADD CONSTRAINT "Lapsit_kotamaopsId_fkey" FOREIGN KEY ("kotamaopsId") REFERENCES "Kotamaops"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Lapsit" ADD CONSTRAINT "Lapsit_reporterId_fkey" FOREIGN KEY ("reporterId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

