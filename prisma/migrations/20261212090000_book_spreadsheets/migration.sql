-- Links to the yearly "Keuangan" and "HPP" Google Sheets books the web writes.

-- CreateEnum
CREATE TYPE "BookKind" AS ENUM ('KEUANGAN', 'HPP');

-- CreateTable
CREATE TABLE "BookSpreadsheet" (
    "kind" "BookKind" NOT NULL,
    "year" INTEGER NOT NULL,
    "spreadsheetId" TEXT NOT NULL,
    "lastPushedAt" TIMESTAMP(3),
    "lastPushError" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BookSpreadsheet_pkey" PRIMARY KEY ("kind","year")
);

-- Same as every other table: no access through the public API.
ALTER TABLE "BookSpreadsheet" ENABLE ROW LEVEL SECURITY;
