// Cash book ("Buku Kas"): pure helpers shared by server and client.
//
// Every day's spending lands in one category, and the categories are
// set up in the app. Stock purchases (MaterialMovement BELI) are shown as entries of the
// category keyed "BAHAN", so a sack of flour is recorded once and counts both
// as stock and as spending.

export type ExpenseGroup = "USAHA" | "RUMAH";

export const GROUP_LABEL: Record<ExpenseGroup, string> = {
  USAHA: "Usaha",
  RUMAH: "Rumah Tangga",
};

export const MATERIAL_KEY = "BAHAN";
// Filled by "Bayar upah" in Absensi only, so wages are never entered twice.
export const WAGE_KEY = "UPAH";

export type CashCategory = {
  id: number;
  name: string;
  group: ExpenseGroup;
  key: string | null;
  hint: string;
  sortOrder: number;
  archived: boolean;
};

export type CashEntry = {
  id: number;
  source: "expense" | "stock"; // stock: a material purchase, edited in Bahan Baku
  date: string; // YYYY-MM-DD
  categoryId: number;
  name: string;
  qty: number | null;
  unit: string; // stock entries only: the material's unit
  unitPrice: number | null;
  amount: number;
  note: string;
  materialId: number | null;
};

export const MAX_AMOUNT = 2_000_000_000; // fits a Postgres integer
export const MAX_QTY = 1_000_000;

export function sortCategories(list: CashCategory[]): CashCategory[] {
  const order: Record<ExpenseGroup, number> = { USAHA: 0, RUMAH: 1 };
  return [...list].sort(
    (a, b) =>
      order[a.group] - order[b.group] ||
      a.sortOrder - b.sortOrder ||
      a.name.localeCompare(b.name)
  );
}

// The categories to choose from for a new entry. An old entry keeps its own.
export const entryCategories = (list: CashCategory[], current?: number): CashCategory[] =>
  list.filter((c) => c.id === current || (!c.archived && c.key !== WAGE_KEY));

export type MonthSummary = {
  total: number;
  byCategory: Map<number, number>;
  byGroup: Record<ExpenseGroup, number>;
};

export function summarize(entries: CashEntry[], categories: CashCategory[]): MonthSummary {
  const groupOf = new Map(categories.map((c) => [c.id, c.group]));
  const byCategory = new Map<number, number>();
  const byGroup: Record<ExpenseGroup, number> = { USAHA: 0, RUMAH: 0 };
  let total = 0;
  for (const e of entries) {
    byCategory.set(e.categoryId, (byCategory.get(e.categoryId) ?? 0) + e.amount);
    const g = groupOf.get(e.categoryId);
    if (g) byGroup[g] += e.amount;
    total += e.amount;
  }
  return { total, byCategory, byGroup };
}

// Entries per day, newest day first; within a day in the order they were made.
export function byDay(entries: CashEntry[]): { date: string; entries: CashEntry[]; total: number }[] {
  const days = new Map<string, CashEntry[]>();
  for (const e of entries) days.set(e.date, [...(days.get(e.date) ?? []), e]);
  return [...days]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([date, list]) => ({
      date,
      entries: list,
      total: list.reduce((s, e) => s + e.amount, 0),
    }));
}

// One row per month of a year: spending per category and sales.
export type RecapCell = { month: number; categoryId: number; amount: number };

export function yearRecap(
  cells: RecapCell[],
  sales: { month: number; amount: number }[]
): { month: number; sales: number; byCategory: Map<number, number>; total: number }[] {
  return Array.from({ length: 12 }, (_, i) => {
    const month = i + 1;
    const byCategory = new Map<number, number>();
    for (const c of cells) {
      if (c.month === month) {
        byCategory.set(c.categoryId, (byCategory.get(c.categoryId) ?? 0) + c.amount);
      }
    }
    const total = [...byCategory.values()].reduce((s, v) => s + v, 0);
    const sold = sales.filter((s) => s.month === month).reduce((s, v) => s + v.amount, 0);
    return { month, sales: sold, byCategory, total };
  });
}

// "gas" typed again: remember its category and last unit price/amount.
export type Suggestion = {
  name: string;
  categoryId: number;
  unitPrice: number | null;
  amount: number;
};

export const nameKey = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();

// `recent` newest first; the first time a name is seen wins.
export function suggestions(recent: Suggestion[]): Suggestion[] {
  const seen = new Map<string, Suggestion>();
  for (const r of recent) {
    const k = nameKey(r.name);
    if (k && !seen.has(k)) seen.set(k, { ...r, name: r.name.trim() });
  }
  return [...seen.values()];
}

// The brands of a material's purchases, newest first, each once however it was
// written ("blueband", "Blueband ").
export function brandsOf(bought: string[], max = 4): string[] {
  const seen = new Map<string, string>();
  for (const b of bought) if (nameKey(b) && !seen.has(nameKey(b))) seen.set(nameKey(b), b.trim());
  return [...seen.values()].slice(0, max);
}

// Total from quantity × unit price, when both are given.
export function lineTotal(qty: number | null, unitPrice: number | null): number | null {
  if (qty === null || unitPrice === null) return null;
  return Math.round(qty * unitPrice);
}
