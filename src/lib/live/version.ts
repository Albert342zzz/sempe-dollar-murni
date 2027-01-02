// "Did anything change?" for two admins working at the same time. Every write
// raises one number in the database (DataVersion); open admin pages ask for it
// every few seconds and refresh themselves when it moved. A number instead of
// a live connection, because it also works on shared hosting and when the
// website runs on more than one server.

import { after } from "next/server";
import type { PrismaClient } from "@/generated/prisma/client";

const WRITES = new Set([
  "create",
  "createMany",
  "createManyAndReturn",
  "update",
  "updateMany",
  "updateManyAndReturn",
  "upsert",
  "delete",
  "deleteMany",
  "$executeRaw",
  "$executeRawUnsafe",
]);

// Bookkeeping of the website itself: nothing an open page shows.
const QUIET = new Set(["DataVersion", "SavedRequest", "SiteEvent", "AiCall", "SalesSpreadsheet", "BookSpreadsheet"]);

export function isVisibleWrite(model: string | undefined, operation: string, result: unknown): boolean {
  if (!WRITES.has(operation) || (model && QUIET.has(model))) return false;
  const count = typeof result === "number" ? result : (result as { count?: unknown } | null)?.count;
  return count !== 0; // updateMany that matched nothing
}

const GATHER_MS = 50;
let waiting: Promise<void> | null = null;

// One raise for all writes of a request. `waiting` is cleared before the raise
// starts: a write that comes in during it gets a raise of its own.
function raise(client: PrismaClient): Promise<void> {
  waiting ??= new Promise<void>((done) => setTimeout(done, GATHER_MS)).then(async () => {
    waiting = null;
    try {
      await client.dataVersion.upsert({ where: { id: 1 }, create: { id: 1, version: 1 }, update: { version: { increment: 1 } } });
    } catch (e) {
      console.error("[live] version not raised", e); // the save itself is fine
    }
  });
  return waiting;
}

// After the response, so a transaction is committed by then and a refresh
// shows the new data.
export function noteWrite(client: PrismaClient): void {
  try {
    after(() => raise(client));
  } catch {
    // Not in a request (scripts, tests): nobody is watching.
  }
}

export async function dataVersion(client: PrismaClient): Promise<number> {
  const row = await client.dataVersion.findUnique({ where: { id: 1 }, select: { version: true } });
  return row?.version ?? 0;
}
