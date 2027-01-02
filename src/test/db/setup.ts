// What a server action needs around it when it runs outside Next.js.
import { vi } from "vitest";

const url = new URL(process.env.DATABASE_URL ?? "none://");
// These tests fill and empty tables: only ever a database made for them.
if (!["localhost", "127.0.0.1"].includes(url.hostname) || !url.pathname.startsWith("/sempe_test_")) {
  throw new Error("Run these tests with `pnpm test:db`, on a local test database.");
}

vi.mock("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {}, unstable_cache: <T>(f: T) => f }));
vi.mock("next/server", async (original) => ({ ...(await original<object>()), after: () => {} }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, getAll: () => [] }), headers: async () => new Headers() }));
// It needs next/server, which would load the real next/headers before the line above.
vi.mock("@/lib/live/version", () => ({ isVisibleWrite: () => false, noteWrite: () => {}, dataVersion: async () => 0 }));
vi.mock("@/lib/require-admin", () => ({ isAdmin: async () => true }));

// The same day for every database and every run.
vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-11-18T05:00:00Z") });
