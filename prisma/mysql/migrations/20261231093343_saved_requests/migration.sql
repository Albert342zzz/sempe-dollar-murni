-- CreateTable
CREATE TABLE `SavedRequest` (
    `key` VARCHAR(191) NOT NULL,
    `fingerprint` TEXT NOT NULL,
    `resultId` INTEGER NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`key`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

