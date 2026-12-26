import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { isDemoDatabase } from "@/lib/demo/guard";
import { seedDemo } from "@/lib/demo/seed";

export const maxDuration = 60;

// Nightly wipe + reseed of the demo database, called by Vercel Cron
// (see vercel.json). Vercel sends `Authorization: Bearer $CRON_SECRET`.
// 404 on the real deployment: needs DEMO_MODE=true AND the demo marker.
export async function GET(req: Request) {
  if (!(await isDemoDatabase(prisma))) {
    return new NextResponse(null, { status: 404 });
  }

  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const result = await seedDemo(prisma);
  return NextResponse.json({ ok: true, ...result });
}
