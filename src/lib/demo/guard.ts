// Demo mode: a separate deployment with its own database full of fake data,
// so the admin panel can be shown publicly without exposing real business data.
//
// Two independent locks keep demo-only features (one-click admin login, nightly
// wipe + reseed) away from the real deployment:
//   1. DEMO_MODE=true must be set in the environment, and
//   2. the database must carry the demo marker (a comment on the public schema),
//      which only the demo seed writes. The production database never has it.
// Both must hold, so a stray env var alone can't wipe or open up real data.

import type { PrismaClient } from "@/generated/prisma/client";
import { isMysql } from "@/lib/database-provider";

export const DEMO_MARKER = "sempe-demo";
export const DEMO_ADMIN_EMAIL = "demo@example.com";

export function isDemoMode(): boolean {
  return process.env.DEMO_MODE === "true";
}

type Db = Pick<PrismaClient, "$queryRaw">;

export async function hasDemoMarker(db: Db): Promise<boolean> {
  if (isMysql()) return false; // the demo runs on PostgreSQL only
  const rows = await db.$queryRaw<{ c: string | null }[]>`
    SELECT obj_description('public'::regnamespace, 'pg_namespace') AS c`;
  return rows[0]?.c === DEMO_MARKER;
}

// Both locks. Use before any demo-only action.
export async function isDemoDatabase(db: Db): Promise<boolean> {
  if (!isDemoMode()) return false;
  try {
    return await hasDemoMarker(db);
  } catch {
    return false;
  }
}

export const DEMO_LOCKED_MESSAGE = "Fitur ini dinonaktifkan di mode demo.";
