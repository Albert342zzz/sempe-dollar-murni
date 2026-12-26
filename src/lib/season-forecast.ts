// Monthly forecast that knows about Lebaran. Pure, does NOT use AI.
//
// Lebaran moves about 11 days earlier each year, so "the same month last year"
// drifts and a straight line misses the peak altogether. Instead every past
// month is compared with the year around it ("2.1x a normal month"), and the
// forecast is the current normal month times that ratio, averaged over past
// months at about the same distance from Lebaran. Recent years count more.
//
// Checked on 12 years of real monthly history, forecasting each month from the
// months before it: 31% off on average, against 71% for a straight line (see
// docs/forecast.md).

import { LEBARAN } from "@/lib/season";

export type MonthValue = { year: number; month: number; value: number };

const DAY = 86_400_000;
const LUNAR_YEAR = 354.4;
const BANDWIDTH = 15; // days; how close to the same distance from Lebaran
const YEARLY_WEIGHT = 0.85; // a year older counts this much
const MIN_AROUND = 8; // months needed around a month to call it normal or not
const MIN_WEIGHT = 0.3; // roughly one month at a comparable moment

type Point = { t: number; value: number }; // t = months since year 0
const index = (year: number, month: number) => year * 12 + month - 1;
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const DATES = Object.values(LEBARAN).map((d) => Date.parse(d));

// Days from the nearest Lebaran to the middle of the month; negative before.
function distance(t: number): number {
  const mid = Date.UTC(Math.floor(t / 12), t % 12, 15);
  return DATES.map((d) => (mid - d) / DAY).reduce((a, b) => (Math.abs(b) < Math.abs(a) ? b : a));
}

// The lunar year is a circle: 170 days after is close to 170 days before.
function apart(a: number, b: number): number {
  const d = Math.abs(a - b) % LUNAR_YEAR;
  return Math.min(d, LUNAR_YEAR - d);
}

// Null when the history is too short to know the season; use a simpler
// forecast then.
export function seasonForecast(history: MonthValue[], target: { year: number; month: number }): number | null {
  const goal = index(target.year, target.month);
  const past: Point[] = history
    .map((h) => ({ t: index(h.year, h.month), value: h.value }))
    .filter((p) => p.t < goal && p.value > 0);
  if (past.length === 0) return null;

  const last = Math.max(...past.map((p) => p.t));
  const lastYear = past.filter((p) => p.t > last - 12).map((p) => p.value);
  if (lastYear.length < MIN_AROUND) return null;

  const goalDistance = distance(goal);
  let weight = 0;
  let sum = 0;
  for (const p of past) {
    const around = past.filter((q) => Math.abs(q.t - p.t) <= 6).map((q) => q.value);
    if (around.length < MIN_AROUND) continue;
    const gap = apart(distance(p.t), goalDistance) / BANDWIDTH;
    const w = Math.exp(-0.5 * gap * gap) * YEARLY_WEIGHT ** ((goal - p.t) / 12);
    weight += w;
    sum += w * (p.value / mean(around));
  }
  if (weight < MIN_WEIGHT) return null;
  return Math.round(mean(lastYear) * (sum / weight));
}
