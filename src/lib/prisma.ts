import { PrismaClient } from "@/generated/prisma/client";
import { databaseAdapter } from "@/lib/database-adapter";
import { isVisibleWrite, noteWrite } from "@/lib/live/version";

// Singleton agar tidak membuat banyak koneksi saat hot-reload (development).
const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
};

function createClient(): PrismaClient {
  const client = new PrismaClient({ adapter: databaseAdapter() });
  const live = client.$extends({
    name: "live",
    query: {
      async $allOperations({ model, operation, args, query }) {
        const result = await query(args);
        if (isVisibleWrite(model, operation, result)) noteWrite(client);
        return result;
      },
    },
  });
  // Same methods as the plain client (the extension adds none), and the plain
  // type is what the rest of the code passes around.
  return live as unknown as PrismaClient;
}

export const prisma = globalForPrisma.prisma ?? createClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
