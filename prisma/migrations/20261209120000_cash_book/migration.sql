-- Cash book: daily spending per category.

-- CreateEnum
CREATE TYPE "ExpenseGroup" AS ENUM ('USAHA', 'RUMAH');

-- CreateTable
CREATE TABLE "ExpenseCategory" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "group" "ExpenseGroup" NOT NULL,
    "key" TEXT,
    "hint" TEXT NOT NULL DEFAULT '',
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "archived" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "ExpenseCategory_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ExpenseCategory_key_key" ON "ExpenseCategory"("key");

-- CreateTable
CREATE TABLE "Expense" (
    "id" SERIAL NOT NULL,
    "date" DATE NOT NULL,
    "categoryId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "qty" DECIMAL(14,3),
    "unitPrice" INTEGER,
    "amount" INTEGER NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Expense_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Expense_amount_check" CHECK ("amount" >= 0)
);
CREATE INDEX "Expense_date_idx" ON "Expense"("date");
CREATE INDEX "Expense_categoryId_idx" ON "Expense"("categoryId");
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "ExpenseCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Generic starting categories; rename, add or archive them in the app. The keys
-- BAHAN (material purchases) and UPAH (wages) are used by the code.
INSERT INTO "ExpenseCategory" ("name", "group", "key", "hint", "sortOrder") VALUES
  ('Bahan Baku & Produksi', 'USAHA', 'BAHAN', 'bahan, gas, kemasan', 10),
  ('Upah Karyawan', 'USAHA', 'UPAH', 'upah harian, borongan', 20),
  ('Transportasi', 'USAHA', NULL, 'bensin, servis kendaraan', 30),
  ('Rumah Tangga', 'RUMAH', NULL, 'belanja, makan', 40),
  ('Listrik & Air', 'RUMAH', NULL, 'tagihan bulanan', 50),
  ('Lain-lain', 'RUMAH', NULL, '', 60);

-- Same as every other table: no public (anon) access through the Data API.
ALTER TABLE "ExpenseCategory" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Expense" ENABLE ROW LEVEL SECURITY;
