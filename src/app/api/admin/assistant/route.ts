import { NextResponse } from "next/server";
import { z } from "zod";
import { isAdmin } from "@/lib/require-admin";
import { isDemoMode } from "@/lib/demo/guard";
import { limitByIp, rateLimit } from "@/lib/rate-limit";
import { assistantProvider, runAssistant } from "@/lib/assistant/agent";
import { ProviderError } from "@/lib/assistant/providers/types";
import { logAiCall } from "@/lib/ai/log";

export const runtime = "nodejs";

const HOUR = 60 * 60 * 1000;
// The demo login is open to anyone, and every question uses a paid or
// rate-limited API, so the demo gets a tighter limit per visitor.
const PER_IP_PER_HOUR = isDemoMode() ? 10 : 30;
// A ceiling for all users together (per server instance, see rate-limit.ts).
// With a paid provider, also set a spend limit in its console as the real backstop.
const DAILY_LIMIT = Number(process.env.ASSISTANT_DAILY_LIMIT) || 100;

const Body = z.object({
  question: z.string().trim().min(1).max(1000),
  // Earlier turns of the same chat (the browser sends them all). Cut down
  // here, not refused, so a long chat keeps working; the agent trims again.
  history: z
    .array(z.object({ role: z.enum(["user", "assistant"]), text: z.string().transform((t) => t.slice(0, 8000)) }))
    .transform((h) => h.slice(-40))
    .default([]),
});

const fail = (error: string, status: number, headers?: HeadersInit) =>
  NextResponse.json({ error }, { status, headers });

// POST /api/admin/assistant  { question, history? } -> { callId, answer, steps, usage, provider, model }
export async function POST(req: Request) {
  if (!(await isAdmin())) return fail("Tidak diizinkan.", 403);
  const provider = assistantProvider();
  if (!provider) return fail("Asisten AI belum diatur (ASSISTANT_PROVIDER / API key).", 503);

  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return fail("Pertanyaan kosong atau terlalu panjang (maks. 1000 huruf).", 400);

  const perIp = limitByIp(req, "assistant", PER_IP_PER_HOUR, HOUR);
  if (!perIp.ok) {
    return fail("Terlalu banyak pertanyaan, coba lagi nanti.", 429, { "Retry-After": String(perIp.retryAfter) });
  }
  const daily = rateLimit("assistant:all", DAILY_LIMIT, 24 * HOUR);
  if (!daily.ok) {
    return fail("Batas pertanyaan hari ini sudah habis.", 429, { "Retry-After": String(daily.retryAfter) });
  }

  // Known before the answer is, so the browser can rate it (👍 / 👎).
  const callId = crypto.randomUUID();
  const started = Date.now();
  const log = { id: callId, feature: "assistant" as const, provider: provider.name, question: body.data.question };
  try {
    const result = await runAssistant(body.data.question, { provider, history: body.data.history });
    console.info(
      `[assistant] ${result.stopReason} steps=${result.steps.length} ${result.provider}/${result.model} ` +
        `in=${result.usage.inputTokens} out=${result.usage.outputTokens}`,
    );
    const stop = result.stopReason;
    logAiCall({
      ...log,
      model: result.model,
      status: stop === "refusal" ? "refusal" : stop === "max_tokens" || stop === "max_steps" ? "cut" : "ok",
      ms: Date.now() - started,
      inputTokens: result.usage.inputTokens,
      outputTokens: result.usage.outputTokens,
      answer: result.answer,
      steps: result.steps,
    });
    return NextResponse.json({ callId, ...result });
  } catch (err) {
    logAiCall({ ...log, model: provider.model, status: "error", error: err instanceof ProviderError ? err.kind : "other", ms: Date.now() - started });
    // Never show raw provider errors to the user; details go to the server log.
    if (err instanceof ProviderError) {
      console.error(`[assistant] ${provider.name} ${err.kind} ${err.status ?? ""}`, err.message);
      if (err.kind === "rate_limit") return fail("Layanan AI sedang sibuk, coba sebentar lagi.", 429);
      if (err.kind === "auth") return fail("Kunci API untuk asisten tidak valid.", 503);
      return fail("Layanan AI sedang bermasalah, coba lagi.", 502);
    }
    console.error("[assistant] failed", err);
    return fail("Terjadi kesalahan.", 500);
  }
}
