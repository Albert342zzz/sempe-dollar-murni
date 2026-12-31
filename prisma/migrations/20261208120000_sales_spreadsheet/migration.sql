-- CreateTable
CREATE TABLE "SalesSpreadsheet" (
    "year" INTEGER NOT NULL,
    "spreadsheetId" TEXT NOT NULL,
    "lastPushedAt" TIMESTAMP(3),
    "lastPushError" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SalesSpreadsheet_pkey" PRIMARY KEY ("year")
);

-- Same as every other table: no public (anon) access through the Data API.
ALTER TABLE "SalesSpreadsheet" ENABLE ROW LEVEL SECURITY;
