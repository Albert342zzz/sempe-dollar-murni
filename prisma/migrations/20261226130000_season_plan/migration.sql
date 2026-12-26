-- CreateTable
CREATE TABLE "SeasonPlan" (
    "year" INTEGER NOT NULL,
    "lebaran" DATE NOT NULL,
    "start" DATE NOT NULL,
    "targets" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SeasonPlan_pkey" PRIMARY KEY ("year")
);

-- No access through the public (anon) Data API, same as every other table.
ALTER TABLE "SeasonPlan" ENABLE ROW LEVEL SECURITY;
