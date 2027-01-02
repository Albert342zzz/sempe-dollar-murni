-- Daily wages, costs shared by every recipe, the weight of a piece, and a
-- counter that tells open admin pages that something changed.
-- AlterTable
ALTER TABLE "Material" ADD COLUMN     "pieceGrams" DECIMAL(12,3);

-- AlterTable
ALTER TABLE "Attendance" ADD COLUMN     "wagePaid" INTEGER,
ADD COLUMN     "wageExpenseId" INTEGER;

-- CreateTable
CREATE TABLE "SharedCost" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "batches" DECIMAL(10,3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SharedCost_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmployeeWage" (
    "id" SERIAL NOT NULL,
    "employeeId" INTEGER NOT NULL,
    "startDate" DATE NOT NULL,
    "amount" INTEGER NOT NULL,

    CONSTRAINT "EmployeeWage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DataVersion" (
    "id" INTEGER NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "DataVersion_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "EmployeeWage_employeeId_startDate_key" ON "EmployeeWage"("employeeId", "startDate");

-- CreateIndex
CREATE INDEX "Attendance_wageExpenseId_idx" ON "Attendance"("wageExpenseId");

-- AddForeignKey
ALTER TABLE "Attendance" ADD CONSTRAINT "Attendance_wageExpenseId_fkey" FOREIGN KEY ("wageExpenseId") REFERENCES "Expense"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmployeeWage" ADD CONSTRAINT "EmployeeWage_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- The one row of the counter.
INSERT INTO "DataVersion" ("id", "version") VALUES (1, 0);

-- No access through the public (anon) Data API, same as every other table.
ALTER TABLE "SharedCost" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "EmployeeWage" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "DataVersion" ENABLE ROW LEVEL SECURITY;
