// The Lebaran season (client-safe, no prisma): most of the year's sales happen
// in the weeks before Lebaran, so stock is built up for months towards a target
// number of recipes ("resep"). This works out how far along that is, the pace
// still needed, and what has to be bought.

import { convertQty, toShoppingRows, type MaterialCost, type RecipeData, type ShoppingRow } from "@/lib/hpp";

// 1 Syawal as celebrated in Indonesia. Dates after 2026 are calculated ahead
// and can move a day when the government announces them; the plan stores its own.
export const LEBARAN: Record<number, string> = {
  2013: "2013-08-08", 2014: "2014-07-28", 2015: "2015-07-17", 2016: "2016-07-06", 2017: "2017-06-25",
  2018: "2018-06-15", 2019: "2019-06-05", 2020: "2020-05-24", 2021: "2021-05-13", 2022: "2022-05-02",
  2023: "2023-04-22", 2024: "2024-04-10", 2025: "2025-03-31", 2026: "2026-03-21", 2027: "2027-03-10",
  2028: "2028-02-27", 2029: "2029-02-15", 2030: "2030-02-05",
};

const DAY = 86_400_000;
const ms = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
export const daysBetween = (from: string, to: string) => Math.round((ms(to) - ms(from)) / DAY);

// The season being worked towards on `today`; null past the end of the table.
export function seasonYear(today: string): number | null {
  const years = Object.keys(LEBARAN).map(Number).sort((a, b) => a - b);
  return years.find((y) => LEBARAN[y] >= today) ?? null;
}

// Stocking up starts about five months ahead, on the first of a month.
export function defaultStart(lebaran: string): string {
  const [y, m] = lebaran.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 - 5, 1)).toISOString().slice(0, 10);
}

export type SeasonTarget = {
  flavorId: string;
  target: number; // recipes wanted for the season
  before: number; // made this season before production was recorded in the web
};
export type SeasonPlan = { year: number; lebaran: string; start: string; targets: SeasonTarget[] };
export type SeasonRun = { flavorId: string | null; date: string; batches: number };

export type SeasonFlavor = { flavorId: string; target: number; done: number; left: number };
export type SeasonProgress = {
  target: number;
  done: number;
  left: number;
  percent: number; // 0-100
  daysLeft: number; // days that can still be worked, today included
  perDay: number | null; // recipes a day still needed; null when no days are left
  recentPerDay: number; // recipes a day over the last 14 days
  flavors: SeasonFlavor[];
  months: { month: string; batches: number }[]; // "2026-12"; recorded in the web
};

const round1 = (n: number) => Math.round(n * 10) / 10;
const RECENT_DAYS = 14;

export function seasonProgress(plan: SeasonPlan, runs: SeasonRun[], today: string): SeasonProgress {
  const season = runs.filter((r) => r.date >= plan.start && r.date < plan.lebaran && r.date <= today);
  const made = new Map<string, number>();
  const months = new Map<string, number>();
  for (const r of season) {
    if (r.flavorId) made.set(r.flavorId, (made.get(r.flavorId) ?? 0) + r.batches);
    const month = r.date.slice(0, 7);
    months.set(month, (months.get(month) ?? 0) + r.batches);
  }
  const planned = new Map(plan.targets.map((t) => [t.flavorId, t]));
  const flavors = [...new Set([...planned.keys(), ...made.keys()])]
    .map((flavorId) => {
      const t = planned.get(flavorId);
      const done = round1((t?.before ?? 0) + (made.get(flavorId) ?? 0));
      return { flavorId, target: t?.target ?? 0, done, left: Math.max(0, round1((t?.target ?? 0) - done)) };
    })
    .filter((f) => f.target > 0 || f.done > 0)
    .sort((a, b) => b.target - a.target || b.done - a.done);

  const total = (pick: (f: SeasonFlavor) => number) => round1(flavors.reduce((s, f) => s + pick(f), 0));
  // Extra of one flavor doesn't make up for another, so count up to each target.
  const target = total((f) => f.target);
  const left = total((f) => f.left);
  const from = today > plan.start ? today : plan.start;
  const daysLeft = Math.max(0, daysBetween(from, plan.lebaran));
  const recent = season.filter((r) => daysBetween(r.date, today) < RECENT_DAYS).reduce((s, r) => s + r.batches, 0);
  return {
    target,
    done: total((f) => f.done),
    left,
    percent: target > 0 ? Math.min(100, Math.floor(((target - left) / target) * 100)) : 0,
    daysLeft,
    perDay: left === 0 ? 0 : daysLeft > 0 ? Math.ceil((left / daysLeft) * 10) / 10 : null,
    recentPerDay: round1(recent / RECENT_DAYS),
    flavors,
    months: [...months].sort(([a], [b]) => a.localeCompare(b)).map(([month, batches]) => ({ month, batches: round1(batches) })),
  };
}

// Ingredients for the recipes still to be made, less what is in stock.
// Packaging isn't included: it depends on the sizes that get filled.
export function seasonShopping(
  flavors: SeasonFlavor[],
  recipes: Map<string, RecipeData>,
  materials: Map<number, MaterialCost>,
): { rows: ShoppingRow[]; noRecipe: string[] } {
  const needs = new Map<number, number>();
  const noRecipe: string[] = [];
  for (const f of flavors) {
    if (f.left <= 0) continue;
    const recipe = recipes.get(f.flavorId);
    if (!recipe) {
      noRecipe.push(f.flavorId);
      continue;
    }
    for (const item of recipe.items) {
      const m = materials.get(item.materialId);
      const base = m ? convertQty(item.qty, item.unit, m.unit) : null;
      if (base !== null) needs.set(item.materialId, (needs.get(item.materialId) ?? 0) + base * f.left);
    }
  }
  return { rows: toShoppingRows(needs, materials), noRecipe };
}

export type SeasonSales = { year: number; lebaran: string; amount: number; months: number };

// Sales of past seasons: the month of Lebaran and the two before it. A season
// with a missing month is left out, it would look like a bad year.
export function pastSeasons(monthly: Map<string, number>, before: number, count = 5): SeasonSales[] {
  const out: SeasonSales[] = [];
  for (let year = before - 1; LEBARAN[year] && out.length < count; year--) {
    const [y, m] = LEBARAN[year].split("-").map(Number);
    const keys = [2, 1, 0].map((back) => new Date(Date.UTC(y, m - 1 - back, 1)).toISOString().slice(0, 7));
    const values = keys.map((k) => monthly.get(k));
    if (values.some((v) => v === undefined)) continue;
    out.push({ year, lebaran: LEBARAN[year], amount: values.reduce<number>((s, v) => s + v!, 0), months: keys.length });
  }
  return out;
}

export const MAX_TARGET = 5000;

export function checkPlan(p: SeasonPlan, flavorIds: string[]): string | null {
  const isDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(ms(s));
  if (!isDay(p.lebaran) || !isDay(p.start)) return "Tanggal tidak valid.";
  if (Number(p.lebaran.slice(0, 4)) !== p.year) return "Tanggal Lebaran harus di tahun musimnya.";
  if (p.start >= p.lebaran) return "Tanggal mulai harus sebelum Lebaran.";
  if (daysBetween(p.start, p.lebaran) > 366) return "Musimnya paling lama satu tahun.";
  for (const t of p.targets) {
    if (!flavorIds.includes(t.flavorId)) return "Ada rasa yang sudah tidak ada. Muat ulang halaman.";
    for (const n of [t.target, t.before]) if (!Number.isFinite(n) || n < 0 || n > MAX_TARGET) return "Jumlah resep tidak valid.";
  }
  if (new Set(p.targets.map((t) => t.flavorId)).size !== p.targets.length) return "Ada rasa yang dobel.";
  if (!p.targets.some((t) => t.target > 0)) return "Isi target minimal satu rasa.";
  return null;
}
