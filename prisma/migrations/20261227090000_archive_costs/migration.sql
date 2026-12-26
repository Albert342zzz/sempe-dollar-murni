-- CreateTable
CREATE TABLE "ArchiveCost" (
    "id" SERIAL NOT NULL,
    "year" INTEGER NOT NULL,
    "month" INTEGER NOT NULL,
    "products" JSONB NOT NULL,
    "materials" JSONB NOT NULL,
    "source" TEXT NOT NULL,
    "importedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ArchiveCost_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ArchiveCost_year_month_key" ON "ArchiveCost"("year", "month");

-- No access through the public (anon) Data API, same as every other table.
ALTER TABLE "ArchiveCost" ENABLE ROW LEVEL SECURITY;
