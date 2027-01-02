import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/require-admin";
import { prisma } from "@/lib/prisma";
import { dataVersion } from "@/lib/live/version";

export const runtime = "nodejs";

// GET /api/admin/changes -> { version }: another number than last time means
// someone saved something (see components/Admin/LiveRefresh).
export async function GET() {
  if (!(await isAdmin())) return NextResponse.json({ error: "Tidak diizinkan." }, { status: 403 });
  return NextResponse.json({ version: await dataVersion(prisma) }, { headers: { "Cache-Control": "private, no-store" } });
}
