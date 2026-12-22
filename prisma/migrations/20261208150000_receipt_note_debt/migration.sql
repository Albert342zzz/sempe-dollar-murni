-- "Keterangan" and "Piutang" per receipt (nota), like the owner's sheet.
ALTER TABLE "SalesReceipt" ADD COLUMN "note" TEXT NOT NULL DEFAULT '';
ALTER TABLE "SalesReceipt" ADD COLUMN "debt" INTEGER NOT NULL DEFAULT 0;
