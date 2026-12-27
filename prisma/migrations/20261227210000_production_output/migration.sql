-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "ProductMovementType" ADD VALUE 'KEMAS_KELUAR';
ALTER TYPE "ProductMovementType" ADD VALUE 'KEMAS_MASUK';

-- AlterTable
ALTER TABLE "ProductMovement" ADD COLUMN     "productionId" INTEGER,
ADD COLUMN     "repackId" INTEGER;

-- CreateTable
CREATE TABLE "Repack" (
    "id" SERIAL NOT NULL,
    "date" DATE NOT NULL,
    "flavorId" TEXT NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Repack_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LeftoverMovement" (
    "id" SERIAL NOT NULL,
    "date" DATE NOT NULL,
    "flavorId" TEXT NOT NULL,
    "qtyKg" DECIMAL(10,3) NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "productionId" INTEGER,
    "repackId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LeftoverMovement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Repack_date_idx" ON "Repack"("date");

-- CreateIndex
CREATE INDEX "LeftoverMovement_flavorId_date_idx" ON "LeftoverMovement"("flavorId", "date");

-- CreateIndex
CREATE INDEX "LeftoverMovement_productionId_idx" ON "LeftoverMovement"("productionId");

-- CreateIndex
CREATE INDEX "LeftoverMovement_repackId_idx" ON "LeftoverMovement"("repackId");

-- CreateIndex
CREATE INDEX "ProductMovement_productionId_idx" ON "ProductMovement"("productionId");

-- CreateIndex
CREATE INDEX "ProductMovement_repackId_idx" ON "ProductMovement"("repackId");

-- AddForeignKey
ALTER TABLE "ProductMovement" ADD CONSTRAINT "ProductMovement_productionId_fkey" FOREIGN KEY ("productionId") REFERENCES "Production"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductMovement" ADD CONSTRAINT "ProductMovement_repackId_fkey" FOREIGN KEY ("repackId") REFERENCES "Repack"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Repack" ADD CONSTRAINT "Repack_flavorId_fkey" FOREIGN KEY ("flavorId") REFERENCES "Flavor"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LeftoverMovement" ADD CONSTRAINT "LeftoverMovement_flavorId_fkey" FOREIGN KEY ("flavorId") REFERENCES "Flavor"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LeftoverMovement" ADD CONSTRAINT "LeftoverMovement_productionId_fkey" FOREIGN KEY ("productionId") REFERENCES "Production"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LeftoverMovement" ADD CONSTRAINT "LeftoverMovement_repackId_fkey" FOREIGN KEY ("repackId") REFERENCES "Repack"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- No access through the public (anon) Data API, same as every other table.
ALTER TABLE "Repack" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "LeftoverMovement" ENABLE ROW LEVEL SECURITY;
