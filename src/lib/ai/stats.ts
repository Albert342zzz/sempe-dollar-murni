// The numbers on /admin/ai, from the rows of the AI log. Pure and client-safe;
// tested in stats.test.ts.

import { parseOutcome } from "@/lib/nota-photo/outcome";

export const FEATURES = ["assistant", "nota-photo", "chat", "recommend", "insight"] as const;
export type Feature = (typeof FEATURES)[number];
export type CallStatus = "ok" | "error" | "refusal" | "cut" | "stopped";

export const TEXT_DAYS = 90; // how long the assistant's questions and answers are kept

export type CallRow = {
  createdAt: Date;
  feature: string;
  status: string;
  ms: number;
  costUsd: number | null;
  rating: number | null;
  outcome: unknown;
};

// A visitor closing the chat halfway is not a failure of the AI.
export const isFailure = (status: string) => status !== "ok" && status !== "stopped";

// The value that p percent of the calls stay under (nearest rank).
export function percentile(values: number[], p: number): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)];
}

export type Summary = { calls: number; failed: number; cost: number; unpriced: number; typicalMs: number | null; slowMs: number | null };

export function summarize(rows: CallRow[]): Summary {
  // Only finished answers: a call that fails at once would make the AI look fast.
  const times = rows.filter((r) => r.status === "ok").map((r) => r.ms);
  return {
    calls: rows.length,
    failed: rows.filter((r) => isFailure(r.status)).length,
    cost: rows.reduce((s, r) => s + (r.costUsd ?? 0), 0),
    unpriced: rows.filter((r) => r.costUsd === null).length,
    typicalMs: percentile(times, 50),
    slowMs: percentile(times, 95),
  };
}

export const byFeature = (rows: CallRow[]) =>
  FEATURES.map((feature) => ({ feature, ...summarize(rows.filter((r) => r.feature === feature)) })).filter((f) => f.calls > 0);

export const wibDay = (d: Date) => new Date(d.getTime() + 7 * 3_600_000).toISOString().slice(0, 10);

// One entry per day up to today (WIB), also for days without any call.
export function perDay(rows: CallRow[], days: number, now: Date): { day: string; calls: number; failed: number }[] {
  const out = Array.from({ length: days }, (_, i) => ({ day: wibDay(new Date(now.getTime() - (days - 1 - i) * 86_400_000)), calls: 0, failed: 0 }));
  const at = new Map(out.map((d) => [d.day, d]));
  for (const r of rows) {
    const d = at.get(wibDay(r.createdAt));
    if (!d) continue;
    d.calls++;
    if (isFailure(r.status)) d.failed++;
  }
  return out;
}

export function ratings(rows: CallRow[]) {
  const answers = rows.filter((r) => r.feature === "assistant" && r.status === "ok");
  return { good: answers.filter((r) => r.rating === 1).length, bad: answers.filter((r) => r.rating === -1).length, answers: answers.length };
}

// The photo reader in real use: the draft against what the admin saved.
export function photoAccuracy(rows: CallRow[]) {
  const photos = rows.filter((r) => r.feature === "nota-photo" && r.status === "ok");
  const saved = photos.map((r) => parseOutcome(r.outcome)).filter((o) => o !== null);
  return {
    photos: photos.length,
    saved: saved.length,
    untouched: saved.filter((o) => o.changed.length === 0).length,
    lines: saved.reduce((s, o) => s + o.lines, 0),
    linesKept: saved.reduce((s, o) => s + o.linesKept, 0),
    unmarked: saved.filter((o) => o.unmarked.length > 0).length,
  };
}

// Questions asked more than once, most frequent first.
export function commonQuestions(questions: string[], top = 5): { question: string; times: number }[] {
  const seen = new Map<string, { question: string; times: number }>();
  for (const q of questions) {
    const key = q.toLowerCase().replace(/[^\p{L}\d\s]/gu, "").replace(/\s+/g, " ").trim();
    if (!key) continue;
    const s = seen.get(key);
    if (s) s.times++;
    else seen.set(key, { question: q.trim(), times: 1 });
  }
  return [...seen.values()].filter((s) => s.times > 1).sort((a, b) => b.times - a.times).slice(0, top);
}
