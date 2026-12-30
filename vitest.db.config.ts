import { defineConfig } from "vitest/config";

// Tests that save to and read from a real, empty database. Run them on one or
// more databases with `pnpm test:db` (scripts/test-db.mjs), never by hand.
export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    environment: "node",
    include: ["src/test/db/**/*.dbtest.ts"],
    setupFiles: ["src/test/db/setup.ts"],
    fileParallelism: false, // one database, one test at a time
    testTimeout: 60_000,
    hookTimeout: 120_000,
  },
});
