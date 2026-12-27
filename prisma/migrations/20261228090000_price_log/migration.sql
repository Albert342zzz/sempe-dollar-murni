-- History of selling prices ("Riwayat Harga Jual").
-- CreateEnum
CREATE TYPE "PriceListKind" AS ENUM ('UMUM', 'GOLONGAN', 'TOKO');

-- CreateTable
CREATE TABLE "PriceLog" (
    "id" SERIAL NOT NULL,
    "changedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "kind" "PriceListKind" NOT NULL,
    "listName" TEXT NOT NULL,
    "flavorId" TEXT NOT NULL,
    "flavorName" TEXT NOT NULL,
    "sizeLabel" TEXT NOT NULL,
    "oldPrice" INTEGER,
    "newPrice" INTEGER,

    CONSTRAINT "PriceLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PriceLog_changedAt_idx" ON "PriceLog"("changedAt");

-- No access through the public (anon) Data API, same as every other table.
ALTER TABLE "PriceLog" ENABLE ROW LEVEL SECURITY;
