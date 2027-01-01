import { NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { prisma } from "@/lib/prisma";
import { isAdmin } from "@/lib/require-admin";
import { isDemoMode } from "@/lib/demo/guard";
import { limitByIp, rateLimit } from "@/lib/rate-limit";
import { SIZE_CODES } from "@/lib/sales-codes";
import { isPhotoReadingOn } from "@/lib/nota-photo/config";
import { PHOTO_MAX_BYTES, preparePhoto } from "@/lib/nota-photo/prepare";
import { photoModel, readNotaPhoto } from "@/lib/nota-photo/read";
import { errorKind, logAiCall } from "@/lib/ai/log";

export const runtime = "nodejs";
export const maxDuration = 60;

const HOUR = 60 * 60 * 1000;
// The demo is open to anyone and every photo costs money.
const PER_IP_PER_HOUR = isDemoMode() ? 5 : 60;
const DAILY_LIMIT = Number(process.env.NOTA_PHOTO_DAILY_LIMIT) || (isDemoMode() ? 40 : 200);

const fail = (error: string, status: number, headers?: HeadersInit) => NextResponse.json({ error }, { status, headers });

// POST /api/admin/nota-photo  form-data { photo } -> { callId, reading }
// Only reads. The photo isn't stored, and nothing is saved: the admin checks the
// filled-in form and saves it like any other nota.
export async function POST(req: Request) {
  if (!(await isAdmin())) return fail("Tidak diizinkan.", 403);
  if (!isPhotoReadingOn()) return fail("Baca foto nota belum diatur.", 503);

  const photo = await req.formData().then((f) => f.get("photo"), () => null);
  if (!(photo instanceof File) || photo.size === 0) return fail("Foto tidak ditemukan.", 400);
  if (photo.size > PHOTO_MAX_BYTES) return fail("Fotonya terlalu besar.", 413);

  let jpeg: Buffer;
  try {
    jpeg = await preparePhoto(Buffer.from(await photo.arrayBuffer()));
  } catch {
    return fail("File ini tidak bisa dibuka sebagai foto.", 400);
  }

  const perIp = limitByIp(req, "nota-photo", PER_IP_PER_HOUR, HOUR);
  if (!perIp.ok) return fail("Terlalu banyak foto, coba lagi nanti.", 429, { "Retry-After": String(perIp.retryAfter) });
  const daily = rateLimit("nota-photo:all", DAILY_LIMIT, 24 * HOUR);
  if (!daily.ok) return fail("Batas foto hari ini sudah habis. Isi nota seperti biasa.", 429, { "Retry-After": String(daily.retryAfter) });

  // Known before the answer is, so the saved nota can be compared with this call.
  const callId = crypto.randomUUID();
  let started = Date.now();
  const log = { id: callId, feature: "nota-photo" as const, provider: "anthropic" };
  try {
    const [flavors, sizes] = await Promise.all([
      prisma.flavor.findMany({ select: { name: true }, orderBy: { createdAt: "asc" } }),
      prisma.size.findMany({ select: { label: true }, orderBy: [{ price: "asc" }, { id: "asc" }] }),
    ]);
    started = Date.now();
    const r = await readNotaPhoto(jpeg, {
      flavors: flavors.map((f) => f.name),
      sizes: [...new Set([...sizes.map((s) => s.label), ...SIZE_CODES.map((s) => s.label)])],
    });
    // Counts only: what is on the nota doesn't belong in the server log.
    console.info(`[nota-photo] ${r.model} nota=${r.reading.isNota} lines=${r.reading.lines.length} in=${r.inputTokens} out=${r.outputTokens} ${Date.now() - started}ms`);
    logAiCall({ ...log, model: r.model, status: "ok", ms: Date.now() - started, inputTokens: r.inputTokens, outputTokens: r.outputTokens });
    return NextResponse.json({ callId, reading: r.reading });
  } catch (err) {
    logAiCall({ ...log, model: photoModel(), status: "error", error: errorKind(err), ms: Date.now() - started });
    console.error("[nota-photo] failed", err instanceof Anthropic.APIError ? `${err.status} ${err.message}` : err);
    if (err instanceof Anthropic.RateLimitError) return fail("Layanan AI sedang sibuk, coba sebentar lagi.", 429);
    return fail("Foto belum bisa dibaca. Coba lagi, atau isi nota seperti biasa.", 502);
  }
}
