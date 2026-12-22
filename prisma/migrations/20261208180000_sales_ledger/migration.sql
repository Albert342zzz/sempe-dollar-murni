-- Shop list, payments towards unpaid receipts, opening balances, receipt IDs.

-- CreateTable
CREATE TABLE "SalesCustomer" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "contact" TEXT NOT NULL DEFAULT '',
    "note" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SalesCustomer_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "SalesCustomer_key_key" ON "SalesCustomer"("key");

-- CreateTable
CREATE TABLE "SalesOpeningDebt" (
    "id" SERIAL NOT NULL,
    "year" INTEGER NOT NULL,
    "customerId" INTEGER NOT NULL,
    "date" DATE,
    "amount" INTEGER NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SalesOpeningDebt_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "SalesOpeningDebt_year_idx" ON "SalesOpeningDebt"("year");
ALTER TABLE "SalesOpeningDebt" ADD CONSTRAINT "SalesOpeningDebt_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "SalesCustomer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- CreateTable
CREATE TABLE "SalesPayment" (
    "id" SERIAL NOT NULL,
    "receiptId" INTEGER,
    "openingDebtId" INTEGER,
    "date" DATE NOT NULL,
    "amount" INTEGER NOT NULL,
    "method" TEXT NOT NULL DEFAULT '',
    "note" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SalesPayment_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "SalesPayment_one_target" CHECK (("receiptId" IS NULL) <> ("openingDebtId" IS NULL)),
    CONSTRAINT "SalesPayment_amount_positive" CHECK ("amount" > 0)
);
CREATE INDEX "SalesPayment_receiptId_idx" ON "SalesPayment"("receiptId");
CREATE INDEX "SalesPayment_openingDebtId_idx" ON "SalesPayment"("openingDebtId");
CREATE INDEX "SalesPayment_date_idx" ON "SalesPayment"("date");
ALTER TABLE "SalesPayment" ADD CONSTRAINT "SalesPayment_receiptId_fkey" FOREIGN KEY ("receiptId") REFERENCES "SalesReceipt"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SalesPayment" ADD CONSTRAINT "SalesPayment_openingDebtId_fkey" FOREIGN KEY ("openingDebtId") REFERENCES "SalesOpeningDebt"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AlterTable
ALTER TABLE "SalesReceipt" ADD COLUMN "code" TEXT NOT NULL DEFAULT '';
ALTER TABLE "SalesReceipt" ADD COLUMN "customerId" INTEGER;
CREATE INDEX "SalesReceipt_customerId_idx" ON "SalesReceipt"("customerId");
ALTER TABLE "SalesReceipt" ADD CONSTRAINT "SalesReceipt_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "SalesCustomer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Backfill: one customer per distinct shop name (case and spaces ignored),
-- named after its most recent spelling.
INSERT INTO "SalesCustomer" ("name", "key")
SELECT (array_agg(btrim("customer") ORDER BY "createdAt" DESC))[1],
       lower(regexp_replace(btrim("customer"), '\s+', ' ', 'g'))
FROM "SalesReceipt"
WHERE btrim("customer") <> ''
GROUP BY 2;

UPDATE "SalesReceipt" r
SET "customerId" = c."id"
FROM "SalesCustomer" c
WHERE c."key" = lower(regexp_replace(btrim(r."customer"), '\s+', ' ', 'g'));

-- Backfill: receipt IDs "YYYY-MM-NNN" in date order within each month.
UPDATE "SalesReceipt" r
SET "code" = n."code"
FROM (
  SELECT r2."id",
         rp."periodYear" || '-' || lpad(rp."periodMonth"::text, 2, '0') || '-' ||
         lpad(row_number() OVER (PARTITION BY rp."periodYear", rp."periodMonth" ORDER BY r2."date" NULLS LAST, r2."id")::text, 3, '0') AS "code"
  FROM "SalesReceipt" r2
  JOIN "SalesReport" rp ON rp."id" = r2."reportId"
) n
WHERE n."id" = r."id";

-- Same as every other table: no public (anon) access through the Data API.
ALTER TABLE "SalesCustomer" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "SalesOpeningDebt" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "SalesPayment" ENABLE ROW LEVEL SECURITY;
