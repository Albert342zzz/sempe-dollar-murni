-- Daily wages, costs shared by every recipe, the weight of a piece, and a
-- counter that tells open admin pages that something changed.
-- AlterTable
ALTER TABLE `Material` ADD COLUMN `pieceGrams` DECIMAL(12, 3) NULL;

-- AlterTable
ALTER TABLE `Attendance` ADD COLUMN `wageExpenseId` INTEGER NULL,
    ADD COLUMN `wagePaid` INTEGER NULL;

-- CreateTable
CREATE TABLE `SharedCost` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` TEXT NOT NULL,
    `amount` INTEGER NOT NULL,
    `batches` DECIMAL(10, 3) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `EmployeeWage` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `employeeId` INTEGER NOT NULL,
    `startDate` DATE NOT NULL,
    `amount` INTEGER NOT NULL,

    UNIQUE INDEX `EmployeeWage_employeeId_startDate_key`(`employeeId`, `startDate`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `DataVersion` (
    `id` INTEGER NOT NULL,
    `version` INTEGER NOT NULL DEFAULT 0,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateIndex
CREATE INDEX `Attendance_wageExpenseId_idx` ON `Attendance`(`wageExpenseId`);

-- AddForeignKey
ALTER TABLE `EmployeeWage` ADD CONSTRAINT `EmployeeWage_employeeId_fkey` FOREIGN KEY (`employeeId`) REFERENCES `Employee`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Attendance` ADD CONSTRAINT `Attendance_wageExpenseId_fkey` FOREIGN KEY (`wageExpenseId`) REFERENCES `Expense`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;


-- The one row of the counter.
INSERT INTO `DataVersion` (`id`, `version`) VALUES (1, 0);
