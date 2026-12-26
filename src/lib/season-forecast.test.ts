import { describe, expect, it } from "vitest";
import { LEBARAN } from "@/lib/season";
import { seasonForecast, type MonthValue } from "@/lib/season-forecast";

// Made-up sales: 100 a month, 300 in the month before the month of Lebaran.
function history(from: number, to: { year: number; month: number }): MonthValue[] {
  const peaks = new Set(
    Object.values(LEBARAN).map((d) => {
      const [y, m] = d.split("-").map(Number);
      return y * 12 + m - 2;
    }),
  );
  const out: MonthValue[] = [];
  for (let t = from * 12; t < to.year * 12 + to.month; t++) out.push({ year: Math.floor(t / 12), month: (t % 12) + 1, value: peaks.has(t) ? 300 : 100 });
  return out;
}

describe("seasonForecast", () => {
  const past = history(2017, { year: 2026, month: 12 });

  it("sees the peak coming although it falls in another month each year", () => {
    const feb = seasonForecast(past, { year: 2027, month: 2 })!; // Lebaran 10 March 2027
    const jun = seasonForecast(past, { year: 2027, month: 6 })!;
    expect(feb).toBeGreaterThan(200);
    expect(jun).toBeGreaterThan(80);
    expect(jun).toBeLessThan(125);
  });
  it("follows the current size of the business", () => {
    const grown = past.map((p) => (p.year >= 2025 ? { ...p, value: p.value * 2 } : p));
    expect(seasonForecast(grown, { year: 2027, month: 6 })!).toBeGreaterThan(160);
  });
  it("ignores the month itself and later ones", () => {
    const target = { year: 2026, month: 6 };
    const until = past.filter((p) => p.year * 12 + p.month < 2026 * 12 + 6);
    expect(seasonForecast([...past], target)).toBe(seasonForecast(until, target));
  });
  it("gives nothing when the history is too short to know the season", () => {
    expect(seasonForecast([], { year: 2027, month: 1 })).toBeNull();
    expect(seasonForecast(history(2026, { year: 2026, month: 6 }), { year: 2026, month: 7 })).toBeNull();
    // Enough months, but none at a comparable moment before Lebaran.
    const sinceApril = history(2026, { year: 2026, month: 12 }).filter((p) => p.month >= 4);
    expect(seasonForecast(sinceApril, { year: 2027, month: 2 })).toBeNull();
  });
});
