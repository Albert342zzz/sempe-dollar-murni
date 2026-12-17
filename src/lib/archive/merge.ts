// Putting the archive next to the detailed books. Pure.
//
// The rule everywhere: a month with detailed sales in the web (SalesReport)
// uses those; the archive only fills months without them. So importing the
// archive can never change a number of the detailed or the live books.

import { ymKey, type ArchiveRow } from "@/lib/archive/types";

export type MonthTotal = { year: number; month: number; amount: number; qty: number };

export type SalesMonth = MonthTotal & { source: "detail" | "archive" };

// Monthly sales from both: detailed months as they are, archive months only
// where no detailed month exists.
export function mergeMonthlySales(detail: MonthTotal[], archive: ArchiveRow[]): SalesMonth[] {
  const out = new Map<string, SalesMonth>();
  for (const d of detail) {
    const key = ymKey(d.year, d.month);
    const prev = out.get(key);
    out.set(key, prev ? { ...prev, amount: prev.amount + d.amount, qty: prev.qty + d.qty } : { ...d, source: "detail" });
  }
  for (const a of archive) {
    const key = ymKey(a.year, a.month);
    if (out.has(key) || a.sales === undefined) continue;
    const qty = Object.values(a.sizeQty ?? {}).reduce((s, v) => s + v, 0);
    out.set(key, { year: a.year, month: a.month, amount: a.sales, qty, source: "archive" });
  }
  return [...out.values()].sort((a, b) => a.year - b.year || a.month - b.month);
}

export type YearTotal = {
  year: number;
  amount: number;
  archiveAmount: number; // the part that comes from the archive
  months: number; // months with sales
  archiveMonths: number; // of which from the archive
};

export function yearlyTotals(months: SalesMonth[]): YearTotal[] {
  const out = new Map<number, YearTotal>();
  for (const m of months) {
    const y = out.get(m.year) ?? { year: m.year, amount: 0, archiveAmount: 0, months: 0, archiveMonths: 0 };
    y.amount += m.amount;
    y.months += 1;
    if (m.source === "archive") {
      y.archiveMonths += 1;
      y.archiveAmount += m.amount;
    }
    out.set(m.year, y);
  }
  return [...out.values()].sort((a, b) => a.year - b.year);
}
