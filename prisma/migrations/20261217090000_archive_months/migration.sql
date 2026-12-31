-- CreateTable
CREATE TABLE "ArchiveMonth" (
    "id" SERIAL NOT NULL,
    "year" INTEGER NOT NULL,
    "month" INTEGER NOT NULL,
    "sales" INTEGER,
    "costs" JSONB,
    "sizeQty" JSONB,
    "production" JSONB,
    "source" TEXT NOT NULL,
    "importedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ArchiveMonth_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ArchiveMonth_year_month_key" ON "ArchiveMonth"("year", "month");
