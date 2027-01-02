-- The row keyed "GAS" holds how many recipes one bottle lasts; the price comes
-- from the latest purchase in the cash book. Gas typed before stays as it is.
-- AlterTable
ALTER TABLE "SharedCost" ADD COLUMN     "key" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "SharedCost_key_key" ON "SharedCost"("key");
