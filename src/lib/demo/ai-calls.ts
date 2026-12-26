// A made-up month of AI use for the demo's /admin/ai page. Real questions are
// never stored in demo mode (every visitor sees the same page), so the ones
// shown there are these.

import type { Prisma } from "@/generated/prisma/client";
import { costUsd } from "@/lib/ai/prices";
import type { Feature } from "@/lib/ai/stats";

const MODEL = "claude-haiku-5-5";

// Typical time (ms) and tokens per call, close to what the evals measured.
const TYPICAL: Record<Feature, [ms: number, input: number, output: number]> = {
  assistant: [2100, 3400, 260],
  "nota-photo": [3000, 3960, 520],
  chat: [1500, 1700, 150],
  recommend: [1200, 900, 120],
  insight: [2400, 700, 380],
};
const PATTERN: Feature[] = ["assistant", "nota-photo", "chat", "nota-photo", "recommend", "assistant", "chat", "nota-photo", "insight"];

const month = (year: number, m: number) => [{ tool: "get_sales_summary", input: { year, month: m }, ok: true }];
const TALK = [
  { q: "Bulan ini jualannya berapa?", a: "Penjualan bulan ini sampai hari ini **Rp 18.450.000** dari 41 nota.", steps: month(2026, 12), rating: 1 },
  { q: "Rasa apa yang paling laku bulan lalu?", a: "Bulan lalu yang paling laku **Keju**, 212 pcs.", steps: month(2026, 11), rating: 1 },
  { q: "Toko mana yang paling banyak belanja?", a: "Saya belum bisa melihat penjualan per toko. Coba buka menu Laporan.", steps: [], rating: -1 },
  { q: "Bandingkan bulan ini dengan bulan lalu", a: "Bulan ini **Rp 18.450.000**, bulan lalu **Rp 24.100.000**. Bulan ini masih berjalan.", steps: [...month(2026, 12), ...month(2026, 11)], rating: null },
  { q: "Berapa stok keju sekarang?", a: "Saya belum bisa melihat stok. Coba buka menu Stok Barang Jadi.", steps: [], rating: -1 },
  { q: "Berapa nota yang belum lunas?", a: "Ada **6 nota** yang belum lunas, totalnya **Rp 2.340.000**.", steps: month(2026, 12), rating: null },
];

export function demoAiCalls(now: Date): Prisma.AiCallCreateManyInput[] {
  const rows: Prisma.AiCallCreateManyInput[] = [];
  let n = 0;
  let asked = 0;
  for (let ago = 29; ago >= 0; ago--) {
    const calls = 3 + ((ago * 7) % 6);
    for (let i = 0; i < calls; i++, n++) {
      const feature = PATTERN[n % PATTERN.length];
      const createdAt = new Date(now.getTime() - ago * 86_400_000 - (i + 1) * 47 * 60_000);
      const wobble = 0.75 + ((n * 37) % 60) / 100; // 0.75 to 1.34, the same on every reset
      const [ms, input, output] = TYPICAL[feature];
      const base = { id: crypto.randomUUID(), createdAt, feature, provider: "anthropic", model: MODEL };
      if (n % 41 === 20) {
        rows.push({ ...base, status: "error", error: n % 2 ? "rate_limit" : "unavailable", ms: 900, costUsd: 0 });
        continue;
      }
      const inputTokens = Math.round(input * (0.9 + wobble / 10));
      const outputTokens = Math.round(output * wobble);
      const done = { ...base, status: "ok", ms: Math.round(ms * wobble * (n % 23 === 7 ? 2 : 1)), inputTokens, outputTokens, costUsd: costUsd("anthropic", MODEL, inputTokens, outputTokens) };
      if (feature === "assistant") {
        const t = TALK[asked++ % TALK.length];
        rows.push({ ...done, question: t.q, answer: t.a, steps: t.steps, rating: t.rating });
      } else if (feature === "nota-photo" && n % 5 !== 0) {
        const lines = 2 + (n % 4);
        const wrong = n % 7 === 0 ? 1 : 0;
        const changed = wrong ? ["items"] : n % 11 === 0 ? ["payment"] : [];
        rows.push({ ...done, outcome: { lines, linesKept: lines - wrong, changed, unmarked: n % 14 === 0 ? changed : [] } });
      } else rows.push(done);
    }
  }
  return rows;
}
