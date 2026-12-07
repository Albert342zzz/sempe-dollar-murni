-- AlterTable
ALTER TABLE "SalesRecord" ADD COLUMN     "receiptId" INTEGER;

-- CreateTable
CREATE TABLE "SalesReceipt" (
    "id" SERIAL NOT NULL,
    "reportId" INTEGER NOT NULL,
    "date" DATE,
    "customer" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SalesReceipt_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SalesReceipt_reportId_date_idx" ON "SalesReceipt"("reportId", "date");

-- CreateIndex
CREATE INDEX "SalesRecord_receiptId_idx" ON "SalesRecord"("receiptId");

-- AddForeignKey
ALTER TABLE "SalesRecord" ADD CONSTRAINT "SalesRecord_receiptId_fkey" FOREIGN KEY ("receiptId") REFERENCES "SalesReceipt"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalesReceipt" ADD CONSTRAINT "SalesReceipt_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "SalesReport"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Same as every other table: no public (anon) access through the Data API.
ALTER TABLE "SalesReceipt" ENABLE ROW LEVEL SECURITY;
