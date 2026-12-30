-- CreateTable
CREATE TABLE `Flavor` (
    `id` VARCHAR(191) NOT NULL,
    `name` TEXT NOT NULL,
    `description` TEXT NOT NULL,
    `accent` TEXT NOT NULL,
    `image` TEXT NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `Size` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `label` VARCHAR(191) NOT NULL,
    `price` INTEGER NOT NULL,
    `netGrams` INTEGER NULL,

    UNIQUE INDEX `Size_label_key`(`label`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `FlavorPrice` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `flavorId` VARCHAR(191) NOT NULL,
    `sizeId` INTEGER NOT NULL,
    `price` INTEGER NOT NULL,

    UNIQUE INDEX `FlavorPrice_flavorId_sizeId_key`(`flavorId`, `sizeId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `Order` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `customerName` TEXT NOT NULL,
    `phone` TEXT NOT NULL,
    `userId` VARCHAR(191) NULL,
    `status` ENUM('BARU', 'DIPROSES', 'SELESAI', 'DIBATALKAN') NOT NULL DEFAULT 'BARU',
    `total` INTEGER NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `Order_userId_idx`(`userId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `OrderItem` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `orderId` INTEGER NOT NULL,
    `flavorId` VARCHAR(191) NOT NULL,
    `sizeLabel` TEXT NOT NULL,
    `qty` INTEGER NOT NULL,
    `price` INTEGER NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `UserProfile` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `userId` VARCHAR(191) NOT NULL,
    `email` TEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
    `nickname` TEXT NOT NULL,
    `phone` TEXT NOT NULL,
    `role` ENUM('USER', 'ADMIN') NOT NULL DEFAULT 'USER',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `UserProfile_userId_key`(`userId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `UserInvite` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `email` VARCHAR(191) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
    `role` ENUM('USER', 'ADMIN') NOT NULL DEFAULT 'ADMIN',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `UserInvite_email_key`(`email`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `SalesReport` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `filename` TEXT NOT NULL,
    `uploadedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `periodMonth` INTEGER NOT NULL,
    `periodYear` INTEGER NOT NULL,
    `totalAmount` INTEGER NOT NULL,
    `totalQty` INTEGER NOT NULL,
    `validRows` INTEGER NOT NULL,
    `skippedRows` INTEGER NOT NULL,
    `skippedRowNums` JSON NOT NULL,
    `aiSummary` TEXT NULL,

    INDEX `SalesReport_periodYear_periodMonth_idx`(`periodYear`, `periodMonth`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `SalesRecord` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `reportId` INTEGER NOT NULL,
    `flavor` TEXT NOT NULL,
    `size` TEXT NOT NULL,
    `qty` INTEGER NOT NULL,
    `unitPrice` INTEGER NOT NULL,
    `amount` INTEGER NOT NULL,
    `receiptId` INTEGER NULL,

    INDEX `SalesRecord_reportId_idx`(`reportId`),
    INDEX `SalesRecord_receiptId_idx`(`receiptId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `SalesReceipt` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `reportId` INTEGER NOT NULL,
    `date` DATE NULL,
    `code` VARCHAR(1000) NOT NULL DEFAULT '',
    `customer` VARCHAR(1000) NOT NULL DEFAULT '',
    `customerId` INTEGER NULL,
    `note` VARCHAR(1000) NOT NULL DEFAULT '',
    `debt` INTEGER NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `SalesReceipt_reportId_date_idx`(`reportId`, `date`),
    INDEX `SalesReceipt_customerId_idx`(`customerId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `SalesCustomer` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` TEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
    `key` VARCHAR(191) NOT NULL,
    `contact` VARCHAR(1000) NOT NULL DEFAULT '',
    `note` VARCHAR(1000) NOT NULL DEFAULT '',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `tierId` INTEGER NULL,

    UNIQUE INDEX `SalesCustomer_key_key`(`key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `SalesOpeningDebt` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `year` INTEGER NOT NULL,
    `customerId` INTEGER NOT NULL,
    `date` DATE NULL,
    `amount` INTEGER NOT NULL,
    `note` VARCHAR(1000) NOT NULL DEFAULT '',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `SalesOpeningDebt_year_idx`(`year`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `SalesPayment` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `receiptId` INTEGER NULL,
    `openingDebtId` INTEGER NULL,
    `date` DATE NOT NULL,
    `amount` INTEGER NOT NULL,
    `method` VARCHAR(1000) NOT NULL DEFAULT '',
    `note` VARCHAR(1000) NOT NULL DEFAULT '',
    `accountId` INTEGER NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `SalesPayment_receiptId_idx`(`receiptId`),
    INDEX `SalesPayment_openingDebtId_idx`(`openingDebtId`),
    INDEX `SalesPayment_date_idx`(`date`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `SalesSpreadsheet` (
    `year` INTEGER NOT NULL,
    `spreadsheetId` TEXT NOT NULL,
    `lastPushedAt` DATETIME(3) NULL,
    `lastPushError` TEXT NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`year`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `BookSpreadsheet` (
    `kind` ENUM('KEUANGAN', 'HPP') NOT NULL,
    `year` INTEGER NOT NULL,
    `spreadsheetId` TEXT NOT NULL,
    `lastPushedAt` DATETIME(3) NULL,
    `lastPushError` TEXT NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`kind`, `year`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `GalleryImage` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `data` LONGBLOB NOT NULL,
    `mimeType` TEXT NOT NULL,
    `alt` TEXT NOT NULL,
    `sortOrder` INTEGER NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `GalleryImage_sortOrder_idx`(`sortOrder`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `Outlet` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` TEXT NOT NULL,
    `address` TEXT NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `Faq` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `question` TEXT NOT NULL,
    `answer` TEXT NOT NULL,
    `sortOrder` INTEGER NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `Faq_sortOrder_idx`(`sortOrder`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `SiteEvent` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `type` VARCHAR(191) NOT NULL,
    `path` TEXT NULL,
    `meta` JSON NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `SiteEvent_type_createdAt_idx`(`type`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `Material` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(191) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
    `category` ENUM('BAHAN', 'KEMASAN') NOT NULL DEFAULT 'BAHAN',
    `unit` TEXT NOT NULL,
    `minStock` DECIMAL(14, 3) NOT NULL DEFAULT 0,
    `packName` VARCHAR(1000) NOT NULL DEFAULT '',
    `packSize` DECIMAL(14, 3) NULL,
    `archived` BOOLEAN NOT NULL DEFAULT false,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `Material_name_key`(`name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `MaterialMovement` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `materialId` INTEGER NOT NULL,
    `type` ENUM('BELI', 'PAKAI', 'RUSAK', 'OPNAME') NOT NULL,
    `date` DATE NOT NULL,
    `qty` DECIMAL(14, 3) NOT NULL,
    `totalPrice` INTEGER NULL,
    `brand` TEXT NULL,
    `supplier` TEXT NULL,
    `note` TEXT NULL,
    `productionId` INTEGER NULL,
    `repackId` INTEGER NULL,
    `accountId` INTEGER NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `MaterialMovement_materialId_date_idx`(`materialId`, `date`),
    INDEX `MaterialMovement_productionId_idx`(`productionId`),
    INDEX `MaterialMovement_repackId_idx`(`repackId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `Production` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `date` DATE NOT NULL,
    `flavorId` VARCHAR(191) NULL,
    `flavorName` TEXT NOT NULL,
    `batches` DECIMAL(10, 3) NOT NULL,
    `outputKg` DECIMAL(14, 3) NOT NULL,
    `materialCost` INTEGER NOT NULL,
    `costComplete` BOOLEAN NOT NULL DEFAULT true,
    `otherCost` INTEGER NOT NULL DEFAULT 0,
    `note` VARCHAR(1000) NOT NULL DEFAULT '',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `Production_date_idx`(`date`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `Recipe` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `flavorId` VARCHAR(191) NOT NULL,
    `yieldKg` DECIMAL(14, 3) NOT NULL,
    `otherCost` INTEGER NOT NULL DEFAULT 0,
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `Recipe_flavorId_key`(`flavorId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `RecipeItem` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `recipeId` INTEGER NOT NULL,
    `materialId` INTEGER NOT NULL,
    `qty` DECIMAL(14, 3) NOT NULL,
    `unit` TEXT NOT NULL,

    UNIQUE INDEX `RecipeItem_recipeId_materialId_key`(`recipeId`, `materialId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `PackagingItem` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `sizeId` INTEGER NOT NULL,
    `materialId` INTEGER NOT NULL,
    `qty` DECIMAL(14, 3) NOT NULL,
    `unit` TEXT NOT NULL,

    UNIQUE INDEX `PackagingItem_sizeId_materialId_key`(`sizeId`, `materialId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `ExpenseCategory` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` TEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
    `group` ENUM('USAHA', 'RUMAH') NOT NULL,
    `key` VARCHAR(191) NULL,
    `hint` VARCHAR(1000) NOT NULL DEFAULT '',
    `sortOrder` INTEGER NOT NULL DEFAULT 0,
    `archived` BOOLEAN NOT NULL DEFAULT false,

    UNIQUE INDEX `ExpenseCategory_key_key`(`key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `Expense` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `date` DATE NOT NULL,
    `categoryId` INTEGER NOT NULL,
    `name` TEXT NOT NULL,
    `qty` DECIMAL(14, 3) NULL,
    `unitPrice` INTEGER NULL,
    `amount` INTEGER NOT NULL,
    `note` VARCHAR(1000) NOT NULL DEFAULT '',
    `accountId` INTEGER NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `Expense_date_idx`(`date`),
    INDEX `Expense_categoryId_idx`(`categoryId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `ProductMovement` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `date` DATE NOT NULL,
    `flavorId` VARCHAR(191) NOT NULL,
    `sizeId` INTEGER NOT NULL,
    `type` ENUM('MASUK', 'RUSAK', 'OPNAME', 'KEMAS_KELUAR', 'KEMAS_MASUK') NOT NULL,
    `qty` INTEGER NOT NULL,
    `note` VARCHAR(1000) NOT NULL DEFAULT '',
    `productionId` INTEGER NULL,
    `repackId` INTEGER NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `ProductMovement_flavorId_sizeId_date_idx`(`flavorId`, `sizeId`, `date`),
    INDEX `ProductMovement_productionId_idx`(`productionId`),
    INDEX `ProductMovement_repackId_idx`(`repackId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `Repack` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `date` DATE NOT NULL,
    `flavorId` VARCHAR(191) NOT NULL,
    `note` VARCHAR(1000) NOT NULL DEFAULT '',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `Repack_date_idx`(`date`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `LeftoverMovement` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `date` DATE NOT NULL,
    `flavorId` VARCHAR(191) NOT NULL,
    `qtyKg` DECIMAL(10, 3) NOT NULL,
    `note` VARCHAR(1000) NOT NULL DEFAULT '',
    `productionId` INTEGER NULL,
    `repackId` INTEGER NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `LeftoverMovement_flavorId_date_idx`(`flavorId`, `date`),
    INDEX `LeftoverMovement_productionId_idx`(`productionId`),
    INDEX `LeftoverMovement_repackId_idx`(`repackId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `CashAccount` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` TEXT NOT NULL,
    `kind` ENUM('KAS', 'BANK', 'EWALLET', 'LAINNYA') NOT NULL DEFAULT 'KAS',
    `openingBalance` INTEGER NOT NULL DEFAULT 0,
    `openingDate` DATE NOT NULL,
    `isDefault` BOOLEAN NOT NULL DEFAULT false,
    `archived` BOOLEAN NOT NULL DEFAULT false,
    `sortOrder` INTEGER NOT NULL DEFAULT 0,
    `note` VARCHAR(1000) NOT NULL DEFAULT '',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `CashTransaction` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `date` DATE NOT NULL,
    `type` ENUM('MASUK', 'KELUAR', 'TRANSFER') NOT NULL,
    `accountId` INTEGER NOT NULL,
    `toAccountId` INTEGER NULL,
    `amount` INTEGER NOT NULL,
    `label` VARCHAR(1000) NOT NULL DEFAULT '',
    `note` VARCHAR(1000) NOT NULL DEFAULT '',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `CashTransaction_accountId_date_idx`(`accountId`, `date`),
    INDEX `CashTransaction_toAccountId_date_idx`(`toAccountId`, `date`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `Employee` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` TEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
    `openingDays` INTEGER NOT NULL DEFAULT 0,
    `openingDate` DATE NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `sortOrder` INTEGER NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `Attendance` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `employeeId` INTEGER NOT NULL,
    `date` DATE NOT NULL,
    `status` ENUM('MASUK', 'IJIN') NOT NULL,
    `note` VARCHAR(1000) NOT NULL DEFAULT '',

    INDEX `Attendance_date_idx`(`date`),
    UNIQUE INDEX `Attendance_employeeId_date_key`(`employeeId`, `date`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `CustomerPrice` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `customerId` INTEGER NOT NULL,
    `flavorId` VARCHAR(191) NOT NULL,
    `sizeId` INTEGER NOT NULL,
    `price` INTEGER NOT NULL,

    UNIQUE INDEX `CustomerPrice_customerId_flavorId_sizeId_key`(`customerId`, `flavorId`, `sizeId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `PriceTier` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(191) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
    `sortOrder` INTEGER NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `PriceTier_name_key`(`name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `TierPrice` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `tierId` INTEGER NOT NULL,
    `flavorId` VARCHAR(191) NOT NULL,
    `sizeId` INTEGER NOT NULL,
    `price` INTEGER NOT NULL,

    UNIQUE INDEX `TierPrice_tierId_flavorId_sizeId_key`(`tierId`, `flavorId`, `sizeId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `PriceLog` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `changedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `kind` ENUM('UMUM', 'GOLONGAN', 'TOKO') NOT NULL,
    `listName` TEXT NOT NULL,
    `flavorId` TEXT NOT NULL,
    `flavorName` TEXT NOT NULL,
    `sizeLabel` TEXT NOT NULL,
    `oldPrice` INTEGER NULL,
    `newPrice` INTEGER NULL,

    INDEX `PriceLog_changedAt_idx`(`changedAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `ArchiveMonth` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `year` INTEGER NOT NULL,
    `month` INTEGER NOT NULL,
    `sales` INTEGER NULL,
    `costs` JSON NULL,
    `sizeQty` JSON NULL,
    `production` JSON NULL,
    `source` TEXT NOT NULL,
    `importedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `ArchiveMonth_year_month_key`(`year`, `month`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `ArchiveCost` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `year` INTEGER NOT NULL,
    `month` INTEGER NOT NULL,
    `products` JSON NOT NULL,
    `materials` JSON NOT NULL,
    `source` TEXT NOT NULL,
    `importedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `ArchiveCost_year_month_key`(`year`, `month`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `ReminderSkip` (
    `key` VARCHAR(191) NOT NULL,
    `date` DATE NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`key`, `date`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `SeasonPlan` (
    `year` INTEGER NOT NULL,
    `lebaran` DATE NOT NULL,
    `start` DATE NOT NULL,
    `targets` JSON NOT NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`year`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- CreateTable
CREATE TABLE `AiCall` (
    `id` CHAR(36) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `feature` TEXT NOT NULL,
    `provider` TEXT NOT NULL,
    `model` TEXT NOT NULL,
    `status` TEXT NOT NULL,
    `error` TEXT NULL,
    `ms` INTEGER NOT NULL,
    `inputTokens` INTEGER NOT NULL DEFAULT 0,
    `outputTokens` INTEGER NOT NULL DEFAULT 0,
    `costUsd` DOUBLE NULL,
    `question` TEXT NULL,
    `answer` TEXT NULL,
    `steps` JSON NULL,
    `rating` INTEGER NULL,
    `outcome` JSON NULL,

    INDEX `AiCall_createdAt_idx`(`createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- AddForeignKey
ALTER TABLE `FlavorPrice` ADD CONSTRAINT `FlavorPrice_flavorId_fkey` FOREIGN KEY (`flavorId`) REFERENCES `Flavor`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `FlavorPrice` ADD CONSTRAINT `FlavorPrice_sizeId_fkey` FOREIGN KEY (`sizeId`) REFERENCES `Size`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `OrderItem` ADD CONSTRAINT `OrderItem_orderId_fkey` FOREIGN KEY (`orderId`) REFERENCES `Order`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `OrderItem` ADD CONSTRAINT `OrderItem_flavorId_fkey` FOREIGN KEY (`flavorId`) REFERENCES `Flavor`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SalesRecord` ADD CONSTRAINT `SalesRecord_reportId_fkey` FOREIGN KEY (`reportId`) REFERENCES `SalesReport`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SalesRecord` ADD CONSTRAINT `SalesRecord_receiptId_fkey` FOREIGN KEY (`receiptId`) REFERENCES `SalesReceipt`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SalesReceipt` ADD CONSTRAINT `SalesReceipt_reportId_fkey` FOREIGN KEY (`reportId`) REFERENCES `SalesReport`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SalesReceipt` ADD CONSTRAINT `SalesReceipt_customerId_fkey` FOREIGN KEY (`customerId`) REFERENCES `SalesCustomer`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SalesCustomer` ADD CONSTRAINT `SalesCustomer_tierId_fkey` FOREIGN KEY (`tierId`) REFERENCES `PriceTier`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SalesOpeningDebt` ADD CONSTRAINT `SalesOpeningDebt_customerId_fkey` FOREIGN KEY (`customerId`) REFERENCES `SalesCustomer`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SalesPayment` ADD CONSTRAINT `SalesPayment_receiptId_fkey` FOREIGN KEY (`receiptId`) REFERENCES `SalesReceipt`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SalesPayment` ADD CONSTRAINT `SalesPayment_openingDebtId_fkey` FOREIGN KEY (`openingDebtId`) REFERENCES `SalesOpeningDebt`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SalesPayment` ADD CONSTRAINT `SalesPayment_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `CashAccount`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `MaterialMovement` ADD CONSTRAINT `MaterialMovement_materialId_fkey` FOREIGN KEY (`materialId`) REFERENCES `Material`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `MaterialMovement` ADD CONSTRAINT `MaterialMovement_productionId_fkey` FOREIGN KEY (`productionId`) REFERENCES `Production`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `MaterialMovement` ADD CONSTRAINT `MaterialMovement_repackId_fkey` FOREIGN KEY (`repackId`) REFERENCES `Repack`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `MaterialMovement` ADD CONSTRAINT `MaterialMovement_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `CashAccount`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Production` ADD CONSTRAINT `Production_flavorId_fkey` FOREIGN KEY (`flavorId`) REFERENCES `Flavor`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Recipe` ADD CONSTRAINT `Recipe_flavorId_fkey` FOREIGN KEY (`flavorId`) REFERENCES `Flavor`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `RecipeItem` ADD CONSTRAINT `RecipeItem_recipeId_fkey` FOREIGN KEY (`recipeId`) REFERENCES `Recipe`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `RecipeItem` ADD CONSTRAINT `RecipeItem_materialId_fkey` FOREIGN KEY (`materialId`) REFERENCES `Material`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PackagingItem` ADD CONSTRAINT `PackagingItem_sizeId_fkey` FOREIGN KEY (`sizeId`) REFERENCES `Size`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PackagingItem` ADD CONSTRAINT `PackagingItem_materialId_fkey` FOREIGN KEY (`materialId`) REFERENCES `Material`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Expense` ADD CONSTRAINT `Expense_categoryId_fkey` FOREIGN KEY (`categoryId`) REFERENCES `ExpenseCategory`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Expense` ADD CONSTRAINT `Expense_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `CashAccount`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProductMovement` ADD CONSTRAINT `ProductMovement_flavorId_fkey` FOREIGN KEY (`flavorId`) REFERENCES `Flavor`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProductMovement` ADD CONSTRAINT `ProductMovement_sizeId_fkey` FOREIGN KEY (`sizeId`) REFERENCES `Size`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProductMovement` ADD CONSTRAINT `ProductMovement_productionId_fkey` FOREIGN KEY (`productionId`) REFERENCES `Production`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProductMovement` ADD CONSTRAINT `ProductMovement_repackId_fkey` FOREIGN KEY (`repackId`) REFERENCES `Repack`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Repack` ADD CONSTRAINT `Repack_flavorId_fkey` FOREIGN KEY (`flavorId`) REFERENCES `Flavor`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `LeftoverMovement` ADD CONSTRAINT `LeftoverMovement_flavorId_fkey` FOREIGN KEY (`flavorId`) REFERENCES `Flavor`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `LeftoverMovement` ADD CONSTRAINT `LeftoverMovement_productionId_fkey` FOREIGN KEY (`productionId`) REFERENCES `Production`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `LeftoverMovement` ADD CONSTRAINT `LeftoverMovement_repackId_fkey` FOREIGN KEY (`repackId`) REFERENCES `Repack`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CashTransaction` ADD CONSTRAINT `CashTransaction_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `CashAccount`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CashTransaction` ADD CONSTRAINT `CashTransaction_toAccountId_fkey` FOREIGN KEY (`toAccountId`) REFERENCES `CashAccount`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Attendance` ADD CONSTRAINT `Attendance_employeeId_fkey` FOREIGN KEY (`employeeId`) REFERENCES `Employee`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CustomerPrice` ADD CONSTRAINT `CustomerPrice_customerId_fkey` FOREIGN KEY (`customerId`) REFERENCES `SalesCustomer`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CustomerPrice` ADD CONSTRAINT `CustomerPrice_flavorId_fkey` FOREIGN KEY (`flavorId`) REFERENCES `Flavor`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CustomerPrice` ADD CONSTRAINT `CustomerPrice_sizeId_fkey` FOREIGN KEY (`sizeId`) REFERENCES `Size`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `TierPrice` ADD CONSTRAINT `TierPrice_tierId_fkey` FOREIGN KEY (`tierId`) REFERENCES `PriceTier`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `TierPrice` ADD CONSTRAINT `TierPrice_flavorId_fkey` FOREIGN KEY (`flavorId`) REFERENCES `Flavor`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `TierPrice` ADD CONSTRAINT `TierPrice_sizeId_fkey` FOREIGN KEY (`sizeId`) REFERENCES `Size`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;


-- Rules the forms already enforce, checked by the database as well. Two of the
-- PostgreSQL rules are missing: MySQL refuses a CHECK on a column that a
-- foreign key may change (SalesPayment.receiptId / openingDebtId, and
-- CashTransaction.toAccountId).
ALTER TABLE `SalesPayment` ADD CONSTRAINT `SalesPayment_amount_positive` CHECK (`amount` > 0);
ALTER TABLE `Expense` ADD CONSTRAINT `Expense_amount_check` CHECK (`amount` >= 0);
ALTER TABLE `CashTransaction` ADD CONSTRAINT `CashTransaction_amount_check` CHECK (`amount` > 0);
ALTER TABLE `ProductMovement` ADD CONSTRAINT `ProductMovement_qty_check` CHECK (`qty` >= 0);
ALTER TABLE `CustomerPrice` ADD CONSTRAINT `CustomerPrice_price_check` CHECK (`price` >= 0);

-- Rows the app starts with, the same as in the PostgreSQL migrations. The keys
-- BAHAN (material purchases) and UPAH (wages) are used by the code.
INSERT INTO `ExpenseCategory` (`name`, `group`, `key`, `hint`, `sortOrder`) VALUES
  ('Bahan Baku & Produksi', 'USAHA', 'BAHAN', 'bahan, gas, kemasan', 10),
  ('Upah Karyawan', 'USAHA', 'UPAH', 'upah harian, borongan', 20),
  ('Transportasi', 'USAHA', NULL, 'bensin, servis kendaraan', 30),
  ('Rumah Tangga', 'RUMAH', NULL, 'belanja, makan', 40),
  ('Listrik & Air', 'RUMAH', NULL, 'tagihan bulanan', 50),
  ('Lain-lain', 'RUMAH', NULL, '', 60);
INSERT INTO `CashAccount` (`name`, `kind`, `openingBalance`, `openingDate`, `isDefault`, `sortOrder`)
VALUES ('Kas', 'KAS', 0, '2027-01-01', true, 10);
INSERT INTO `PriceTier` (`name`, `sortOrder`) VALUES ('Kulakan', 1);
