-- Packaging used by a repack, taken out of the material stock together with it.
-- AlterTable
ALTER TABLE "MaterialMovement" ADD COLUMN     "repackId" INTEGER;

-- CreateIndex
CREATE INDEX "MaterialMovement_repackId_idx" ON "MaterialMovement"("repackId");

-- AddForeignKey
ALTER TABLE "MaterialMovement" ADD CONSTRAINT "MaterialMovement_repackId_fkey" FOREIGN KEY ("repackId") REFERENCES "Repack"("id") ON DELETE CASCADE ON UPDATE CASCADE;
