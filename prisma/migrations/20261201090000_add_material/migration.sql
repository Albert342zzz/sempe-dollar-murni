-- CreateEnum
CREATE TYPE "MaterialCategory" AS ENUM ('BAHAN', 'KEMASAN');

-- CreateEnum
CREATE TYPE "MaterialMovementType" AS ENUM ('BELI', 'PAKAI', 'RUSAK', 'OPNAME');

-- CreateTable
CREATE TABLE "Material" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "category" "MaterialCategory" NOT NULL DEFAULT 'BAHAN',
    "unit" TEXT NOT NULL,
    "minStock" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "archived" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Material_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MaterialMovement" (
    "id" SERIAL NOT NULL,
    "materialId" INTEGER NOT NULL,
    "type" "MaterialMovementType" NOT NULL,
    "date" DATE NOT NULL,
    "qty" DECIMAL(14,3) NOT NULL,
    "totalPrice" INTEGER,
    "brand" TEXT,
    "supplier" TEXT,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MaterialMovement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Material_name_key" ON "Material"("name");

-- CreateIndex
CREATE INDEX "MaterialMovement_materialId_date_idx" ON "MaterialMovement"("materialId", "date");

-- AddForeignKey
ALTER TABLE "MaterialMovement" ADD CONSTRAINT "MaterialMovement_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "Material"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Purchase prices are internal: with RLS on and no policies, the public
-- Supabase API can't reach these tables. Prisma connects as the owner.
ALTER TABLE "Material" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "MaterialMovement" ENABLE ROW LEVEL SECURITY;
