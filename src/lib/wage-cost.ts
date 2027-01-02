// Wages in the HPP (client-safe, no prisma). Absensi is the only place where
// wages are entered: what the attendance of the last days cost, divided by the
// recipes made on those days, is the wage cost of one recipe.

import { wageSum, type Wage, type WorkDay } from "@/lib/attendance";
import type { SharedCost } from "@/lib/hpp";

export const WAGE_COST_DAYS = 30;

export type WageCost = { amount: number; batches: number; workDays: number; from: string; to: string };

// "Upah karyawan", "Gaji harian": not typed as a shared cost or an expense.
export const isWageName = (name: string) => /\b(upah|gaji)\b/i.test(name);

// `from`: the first day on which both attendance and production were kept, so
// wages are never divided by the recipes of another period.
export function wageCost(
  people: { wages: Wage[]; days: WorkDay[] }[],
  runs: { date: string; batches: number }[],
  from: string,
  to: string,
): WageCost | null {
  const inside = (d: { date: string }) => d.date >= from && d.date <= to;
  const sums = people.map((p) => wageSum(p.days.filter(inside), p.wages));
  const amount = sums.reduce((s, x) => s + x.total, 0);
  const batches = Math.round(runs.filter(inside).reduce((s, r) => s + r.batches, 0) * 1000) / 1000;
  if (amount <= 0 || batches <= 0) return null;
  return { amount, batches, workDays: sums.reduce((s, x) => s + x.days - x.noWage, 0), from, to };
}

// The automatic wages take the place of the ones typed before. Those keep
// counting until there is something to calculate with, so the HPP doesn't drop.
export function withWages(typed: SharedCost[], wages: WageCost | null): SharedCost[] {
  if (!wages) return typed;
  return [{ id: 0, name: "Upah karyawan", amount: wages.amount, batches: wages.batches, wages }, ...typed.filter((c) => !isWageName(c.name))];
}
