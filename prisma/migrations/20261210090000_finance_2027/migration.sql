-- Finished goods stock, cash & bank accounts, attendance, special prices per shop.

-- CreateEnum
CREATE TYPE "ProductMovementType" AS ENUM ('MASUK', 'RUSAK', 'OPNAME');

-- CreateEnum
CREATE TYPE "CashAccountKind" AS ENUM ('KAS', 'BANK', 'EWALLET', 'LAINNYA');

-- CreateEnum
CREATE TYPE "CashTransactionType" AS ENUM ('MASUK', 'KELUAR', 'TRANSFER');

-- CreateEnum
CREATE TYPE "AttendanceStatus" AS ENUM ('HADIR', 'SETENGAH', 'IJIN', 'SAKIT', 'ALPHA', 'LIBUR');

-- AlterTable
ALTER TABLE "Expense" ADD COLUMN     "accountId" INTEGER,
ADD COLUMN     "ref" TEXT;

-- AlterTable
ALTER TABLE "MaterialMovement" ADD COLUMN     "accountId" INTEGER;

-- AlterTable
ALTER TABLE "SalesPayment" ADD COLUMN     "accountId" INTEGER;

-- CreateTable
CREATE TABLE "ProductMovement" (
    "id" SERIAL NOT NULL,
    "date" DATE NOT NULL,
    "flavorId" TEXT NOT NULL,
    "sizeId" INTEGER NOT NULL,
    "type" "ProductMovementType" NOT NULL,
    "qty" INTEGER NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProductMovement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CashAccount" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "kind" "CashAccountKind" NOT NULL DEFAULT 'KAS',
    "openingBalance" INTEGER NOT NULL DEFAULT 0,
    "openingDate" DATE NOT NULL,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "archived" BOOLEAN NOT NULL DEFAULT false,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "note" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CashAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CashTransaction" (
    "id" SERIAL NOT NULL,
    "date" DATE NOT NULL,
    "type" "CashTransactionType" NOT NULL,
    "accountId" INTEGER NOT NULL,
    "toAccountId" INTEGER,
    "amount" INTEGER NOT NULL,
    "label" TEXT NOT NULL DEFAULT '',
    "note" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CashTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Employee" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "dailyWage" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "note" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Employee_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Attendance" (
    "id" SERIAL NOT NULL,
    "employeeId" INTEGER NOT NULL,
    "date" DATE NOT NULL,
    "status" "AttendanceStatus" NOT NULL,

    CONSTRAINT "Attendance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CustomerPrice" (
    "id" SERIAL NOT NULL,
    "customerId" INTEGER NOT NULL,
    "flavorId" TEXT NOT NULL,
    "sizeId" INTEGER NOT NULL,
    "price" INTEGER NOT NULL,

    CONSTRAINT "CustomerPrice_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ProductMovement_flavorId_sizeId_date_idx" ON "ProductMovement"("flavorId", "sizeId", "date");

-- CreateIndex
CREATE INDEX "CashTransaction_accountId_date_idx" ON "CashTransaction"("accountId", "date");

-- CreateIndex
CREATE INDEX "CashTransaction_toAccountId_date_idx" ON "CashTransaction"("toAccountId", "date");

-- CreateIndex
CREATE INDEX "Attendance_date_idx" ON "Attendance"("date");

-- CreateIndex
CREATE UNIQUE INDEX "Attendance_employeeId_date_key" ON "Attendance"("employeeId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "CustomerPrice_customerId_flavorId_sizeId_key" ON "CustomerPrice"("customerId", "flavorId", "sizeId");

-- CreateIndex
CREATE UNIQUE INDEX "Expense_ref_key" ON "Expense"("ref");

-- AddForeignKey
ALTER TABLE "SalesPayment" ADD CONSTRAINT "SalesPayment_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "CashAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MaterialMovement" ADD CONSTRAINT "MaterialMovement_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "CashAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "CashAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductMovement" ADD CONSTRAINT "ProductMovement_flavorId_fkey" FOREIGN KEY ("flavorId") REFERENCES "Flavor"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductMovement" ADD CONSTRAINT "ProductMovement_sizeId_fkey" FOREIGN KEY ("sizeId") REFERENCES "Size"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CashTransaction" ADD CONSTRAINT "CashTransaction_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "CashAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CashTransaction" ADD CONSTRAINT "CashTransaction_toAccountId_fkey" FOREIGN KEY ("toAccountId") REFERENCES "CashAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attendance" ADD CONSTRAINT "Attendance_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CustomerPrice" ADD CONSTRAINT "CustomerPrice_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "SalesCustomer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CustomerPrice" ADD CONSTRAINT "CustomerPrice_flavorId_fkey" FOREIGN KEY ("flavorId") REFERENCES "Flavor"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CustomerPrice" ADD CONSTRAINT "CustomerPrice_sizeId_fkey" FOREIGN KEY ("sizeId") REFERENCES "Size"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- One cash account to start with; entries without an account land here.
INSERT INTO "CashAccount" ("name", "kind", "openingBalance", "openingDate", "isDefault", "sortOrder")
VALUES ('Kas', 'KAS', 0, DATE '2027-01-01', true, 10);

-- Same as every other table: no public (anon) access through the Data API.
ALTER TABLE "ProductMovement" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CashAccount" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CashTransaction" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Employee" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Attendance" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CustomerPrice" ENABLE ROW LEVEL SECURITY;

-- Guards the forms already enforce.
ALTER TABLE "CashTransaction" ADD CONSTRAINT "CashTransaction_amount_check" CHECK ("amount" > 0);
ALTER TABLE "CashTransaction" ADD CONSTRAINT "CashTransaction_transfer_check"
  CHECK (("type" = 'TRANSFER') = ("toAccountId" IS NOT NULL) AND "toAccountId" IS DISTINCT FROM "accountId");
ALTER TABLE "ProductMovement" ADD CONSTRAINT "ProductMovement_qty_check" CHECK ("qty" >= 0);
ALTER TABLE "CustomerPrice" ADD CONSTRAINT "CustomerPrice_price_check" CHECK ("price" >= 0);
