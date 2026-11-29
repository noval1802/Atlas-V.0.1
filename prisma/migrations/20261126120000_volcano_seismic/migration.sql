-- CreateTable
CREATE TABLE "VolcanoSeismic" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "level" INTEGER NOT NULL,
    "periodStart" TIMESTAMP(3) NOT NULL,
    "counts" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VolcanoSeismic_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "VolcanoSeismic_code_periodStart_key" ON "VolcanoSeismic"("code", "periodStart");

-- CreateIndex
CREATE INDEX "VolcanoSeismic_periodStart_idx" ON "VolcanoSeismic"("periodStart");
