import { PrismaClient } from "@/generated/prisma/client";
import { databaseAdapter } from "@/lib/database-adapter";

// Singleton agar tidak membuat banyak koneksi saat hot-reload (development).
const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
};

export const prisma = globalForPrisma.prisma ?? new PrismaClient({ adapter: databaseAdapter() });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
