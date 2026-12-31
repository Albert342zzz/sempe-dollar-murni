-- Material packs ("karung" of 25 kg) and production runs that use up stock.

-- AlterTable
ALTER TABLE "Material" ADD COLUMN "packName" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Material" ADD COLUMN "packSize" DECIMAL(14,3);

-- CreateTable
CREATE TABLE "Production" (
    "id" SERIAL NOT NULL,
    "date" DATE NOT NULL,
    "flavorId" TEXT,
    "flavorName" TEXT NOT NULL,
    "batches" DECIMAL(10,3) NOT NULL,
    "outputKg" DECIMAL(14,3) NOT NULL,
    "materialCost" INTEGER NOT NULL,
    "costComplete" BOOLEAN NOT NULL DEFAULT true,
    "otherCost" INTEGER NOT NULL DEFAULT 0,
    "note" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Production_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "Production_date_idx" ON "Production"("date");
ALTER TABLE "Production" ADD CONSTRAINT "Production_flavorId_fkey" FOREIGN KEY ("flavorId") REFERENCES "Flavor"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AlterTable
ALTER TABLE "MaterialMovement" ADD COLUMN "productionId" INTEGER;
CREATE INDEX "MaterialMovement_productionId_idx" ON "MaterialMovement"("productionId");
ALTER TABLE "MaterialMovement" ADD CONSTRAINT "MaterialMovement_productionId_fkey" FOREIGN KEY ("productionId") REFERENCES "Production"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Same as every other table: no public (anon) access through the Data API.
ALTER TABLE "Production" ENABLE ROW LEVEL SECURITY;
