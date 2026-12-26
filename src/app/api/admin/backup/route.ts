import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { isAdmin } from "@/lib/require-admin";
import { DEMO_LOCKED_MESSAGE, isDemoMode } from "@/lib/demo/guard";
import { dump } from "@/lib/backup/database";
import { todayWib } from "@/lib/materials";

export const maxDuration = 60;

// GET /api/admin/backup -> every table as one gzipped file (see lib/backup).
export async function GET() {
  if (!(await isAdmin())) return NextResponse.json({ error: "Tidak diizinkan." }, { status: 403 });
  if (isDemoMode()) return NextResponse.json({ error: DEMO_LOCKED_MESSAGE }, { status: 403 });

  // Streamed, so the size isn't limited. If reading fails half-way the file
  // has no last line, and the restore script refuses it.
  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
  const writer = writable.getWriter();
  const encoder = new TextEncoder();
  prisma
    .$transaction(
      async (tx) => {
        for await (const part of dump(tx)) await writer.write(encoder.encode(part));
      },
      { isolationLevel: "RepeatableRead", timeout: 55_000, maxWait: 10_000 },
    )
    .then(() => writer.close())
    .catch((e) => {
      console.error("[backup]", e);
      return writer.abort(e).catch(() => {});
    });

  return new Response(readable.pipeThrough(new CompressionStream("gzip") as unknown as TransformStream<Uint8Array, Uint8Array>), {
    headers: {
      "Content-Type": "application/gzip",
      "Content-Disposition": `attachment; filename="cadangan-sempe-${todayWib()}.jsonl.gz"`,
      "Cache-Control": "private, no-store",
    },
  });
}
