-- Keys of saved forms: sending the same form again doesn't record it twice.
-- CreateTable
CREATE TABLE "SavedRequest" (
    "key" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "resultId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SavedRequest_pkey" PRIMARY KEY ("key")
);

-- No access through the public (anon) Data API, same as every other table.
ALTER TABLE "SavedRequest" ENABLE ROW LEVEL SECURITY;
