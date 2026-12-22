// Month-by-month history for a year ("Rekap Tahunan"): pure calculations that
// turn ledgers into one value per month, the way the old workbook kept one
// copy of each sheet per month. A series has 12 slots, index 0 = January;
// null means "nothing to show" (not started, or before an account opened).

import { monthRange } from "@/lib/sales-month";
import { replayMovements, type Movement } from "@/lib/materials";
import type { MaterialCost } from "@/lib/hpp";

export type Series = (number | null)[];

// One table row and one table (with its own way of totalling) of a year view.
export type YearRow = {
  label: string;
  sub?: string; // small text under the label, e.g. a unit
  values: Series; // 12 slots, index 0 = January
  carried?: boolean[]; // values carried over from an earlier month (shown faded)
};

export type YearView = {
  key: string;
  label: string; // chip label when there are several views
  rows: YearRow[];
  format: "rp" | "qty";
  // Last column: the year's sum, the latest value (balances, prices), or none.
  total: "sum" | "last" | "none";
  // Show the change from the month before: "up-bad" for costs, "up-good" for sales.
  change?: "up-bad" | "up-good";
  footer?: string; // adds a row summing every column, with this label
  note?: string;
  empty?: string;
};

export const emptySeries = (): Series => Array.from({ length: 12 }, () => null);
export const monthEndOf = (year: number, month: number) => monthRange({ year, month }).last;
export const monthStartOf = (year: number, month: number) => monthRange({ year, month }).first;

// Months of `year` that have started by `limit` (YYYY-MM-DD); all 12 when
// there is no limit (future entry allowed while testing).
export function startedMonths(year: number, limit: string | null): number[] {
  return Array.from({ length: 12 }, (_, i) => i + 1).filter((m) => !limit || monthStartOf(year, m) <= limit);
}

// Sums values per key and month: [{ month: 3, key: "Toko A", value: 50000 }].
export function monthlyTotals(rows: { month: number; key: string; value: number }[]): Map<string, number[]> {
  const out = new Map<string, number[]>();
  for (const r of rows) {
    if (r.month < 1 || r.month > 12) continue;
    const series = out.get(r.key) ?? Array.from({ length: 12 }, () => 0);
    series[r.month - 1] += r.value;
    out.set(r.key, series);
  }
  return out;
}

// Keeps only the started months; the rest become null.
export function onlyMonths(values: (number | null)[], months: number[]): Series {
  const keep = new Set(months);
  return values.map((v, i) => (keep.has(i + 1) ? v : null));
}

export type DebtLine = {
  shop: string;
  from: string; // YYYY-MM-DD the debt counts from
  amount: number;
  payments: { date: string; amount: number }[];
};

// What each shop still owed at the end of `until` (inclusive). Only shops
// that owe something are returned.
export function owedByShop(lines: DebtLine[], until: string): Map<string, number> {
  const out = new Map<string, number>();
  for (const l of lines) {
    if (l.from > until) continue;
    const paid = l.payments.filter((p) => p.date <= until).reduce((s, p) => s + p.amount, 0);
    const left = l.amount - paid;
    if (left > 0) out.set(l.shop, (out.get(l.shop) ?? 0) + left);
  }
  return out;
}

export type MaterialMonths = {
  bought: Series; // average unit price paid that month (purchases only)
  price: Series; // that, or the month before (the last known price) when nothing was bought
  carried: boolean[]; // true where `price` is carried over from before
  stock: Series; // stock at the end of the month
};

// One material's prices and stock per month, from its movement ledger.
export function materialMonths(movements: Movement[], year: number, months: number[]): MaterialMonths {
  const out: MaterialMonths = { bought: emptySeries(), price: emptySeries(), carried: Array(12).fill(false), stock: emptySeries() };
  let previous: number | null = null;
  for (const m of months) {
    const first = monthStartOf(year, m);
    const last = monthEndOf(year, m);
    let qty = 0;
    let paid = 0;
    for (const mv of movements) {
      if (mv.type === "BELI" && mv.totalPrice !== null && mv.qty > 0 && mv.date >= first && mv.date <= last) {
        qty += mv.qty;
        paid += mv.totalPrice;
      }
    }
    const state = replayMovements(movements.filter((mv) => mv.date <= last));
    const bought = qty > 0 ? paid / qty : null;
    out.bought[m - 1] = bought;
    // Carry the price shown the month before, so a month without purchases
    // doesn't look like a price change.
    const price: number | null = bought ?? previous ?? state.lastPrice;
    out.price[m - 1] = price;
    out.carried[m - 1] = bought === null && price !== null;
    previous = price;
    out.stock[m - 1] = state.history.length > 0 ? state.stock : null;
  }
  return out;
}

// The materials as they stood at the end of `until`: prices and stock from
// the movements up to that day, so HPP can be recomputed for any month.
export function materialsAt(
  materials: MaterialCost[],
  movements: Map<number, Movement[]>,
  until: string
): MaterialCost[] {
  return materials.map((m) => {
    const state = replayMovements((movements.get(m.id) ?? []).filter((mv) => mv.date <= until));
    return { ...m, avgPrice: state.avgPrice, lastPrice: state.lastPrice, lastBuy: state.lastBuy, stock: state.stock };
  });
}

// Change from the previous month that has a value: 0.1 = 10% up. Null when
// there is nothing to compare with.
export function changeFromPrevious(values: Series, index: number): number | null {
  const v = values[index];
  if (v === null || v === undefined) return null;
  for (let i = index - 1; i >= 0; i--) {
    const prev = values[i];
    if (prev !== null && prev !== undefined) return prev === 0 ? null : v / prev - 1;
  }
  return null;
}
