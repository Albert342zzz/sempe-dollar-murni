-- AlterTable
ALTER TABLE `SharedCost` ADD COLUMN `key` VARCHAR(191) NULL;

-- CreateIndex
CREATE UNIQUE INDEX `SharedCost_key_key` ON `SharedCost`(`key`);

