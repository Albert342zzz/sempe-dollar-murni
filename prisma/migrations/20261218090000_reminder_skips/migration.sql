-- CreateTable
CREATE TABLE "ReminderSkip" (
    "key" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReminderSkip_pkey" PRIMARY KEY ("key","date")
);
