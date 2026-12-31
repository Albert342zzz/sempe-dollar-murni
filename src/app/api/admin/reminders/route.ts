import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { isAdmin } from "@/lib/require-admin";
import { daysBefore, todayWib } from "@/lib/materials";
import { DAILY_KEYS } from "@/lib/reminders";
import { loadReminders } from "@/lib/reminders-data";

export const runtime = "nodejs";

// GET /api/admin/reminders -> { reminders }: what still needs doing (red dots).
export async function GET() {
  if (!(await isAdmin())) return NextResponse.json({ error: "Tidak diizinkan." }, { status: 403 });
  return NextResponse.json({ reminders: await loadReminders() }, { headers: { "Cache-Control": "private, no-store" } });
}

const Skip = z.object({ key: z.enum(DAILY_KEYS), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) });

// POST /api/admin/reminders { key, date } -> "memang tidak ada": that daily
// reminder is fine for that day (yesterday or today only).
export async function POST(req: Request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Tidak diizinkan." }, { status: 403 });
  const body = Skip.safeParse(await req.json().catch(() => null));
  const today = todayWib();
  if (!body.success || (body.data.date !== today && body.data.date !== daysBefore(today, 1))) {
    return NextResponse.json({ error: "Permintaan tidak valid." }, { status: 400 });
  }
  const date = new Date(`${body.data.date}T00:00:00Z`);
  await prisma.reminderSkip.upsert({
    where: { key_date: { key: body.data.key, date } },
    create: { key: body.data.key, date },
    update: {},
  });
  return NextResponse.json({ reminders: await loadReminders() });
}
