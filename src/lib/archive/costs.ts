// The cost history: what a product cost to make (HPP) and sold for, and what
// materials cost, year by year. Old workbooks (ArchiveCost) and the web's own
// records side by side. Pure; loading is in costs-data.ts.

import { ymKey } from "@/lib/archive/types";

export type ProductCostRow = {
  flavor: string;
  size: string; // a size label of the web, e.g. "3kg (karton)"
  hpp: number; // cost of one piece, packaging included
  price?: number; // selling price of one piece
  perRecipe?: number; // how many pieces the cost of one recipe was divided by
};
export type MaterialPriceRow = { name: string; unit: string; price: number }; // price per unit
export type CostMonth = { year: number; month: number; products: ProductCostRow[]; materials: MaterialPriceRow[] };

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isAmount = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v > 0;
const isText = (v: unknown): v is string => typeof v === "string" && v.trim() !== "";

// Checks an import file: { months: [{ year, month, products, materials }] }.
export function parseCostMonths(input: unknown): { months: CostMonth[]; problems: string[] } {
  const problems: string[] = [];
  const months: CostMonth[] = [];
  const list = isObject(input) && Array.isArray(input.months) ? input.months : null;
  if (!list) return { months, problems: ['The file needs a "months" list'] };
  const seen = new Set<string>();

  list.forEach((m: unknown, i) => {
    const year = isObject(m) ? m.year : null;
    const month = isObject(m) ? m.month : null;
    if (!isObject(m) || !Number.isInteger(year) || !Number.isInteger(month) || Number(month) < 1 || Number(month) > 12 || Number(year) < 1990 || Number(year) > 2100) {
      problems.push(`months[${i}]: year or month is missing or out of range`);
      return;
    }
    const key = ymKey(Number(year), Number(month));
    if (seen.has(key)) problems.push(`${key}: listed twice`);
    seen.add(key);

    const names = new Set<string>();
    const products = (Array.isArray(m.products) ? m.products : []).filter((p: unknown): p is ProductCostRow => {
      const ok =
        isObject(p) && isText(p.flavor) && isText(p.size) && isAmount(p.hpp) &&
        (p.price === undefined || isAmount(p.price)) && (p.perRecipe === undefined || isAmount(p.perRecipe));
      if (!ok) problems.push(`${key}: a product without flavor, size or cost: ${JSON.stringify(p)}`);
      else if (names.has(`${p.flavor}|${p.size}`)) problems.push(`${key}: ${p.flavor} ${p.size} listed twice`);
      else names.add(`${p.flavor}|${p.size}`);
      return ok;
    });
    const materials = (Array.isArray(m.materials) ? m.materials : []).filter((p: unknown): p is MaterialPriceRow => {
      const ok = isObject(p) && isText(p.name) && isText(p.unit) && isAmount(p.price);
      if (!ok) problems.push(`${key}: a material without name, unit or price: ${JSON.stringify(p)}`);
      return ok;
    });
    months.push({ year: Number(year), month: Number(month), products, materials });
  });
  return { months, problems };
}

export type CostYear = {
  year: number;
  // Averages over the recorded months; null: nothing recorded that year.
  cost: number | null;
  price: number | null;
  months: number;
};
export type CostSeries = {
  key: string;
  label: string;
  unit: string; // what one price is for: a size or a unit
  years: CostYear[]; // every year from the first to the last, gaps included
  last: { year: number; month: number; cost: number; price: number | null };
  // The recipe's cost was divided by another number of pieces from this month
  // on, which moves the cost without any price changing.
  recount: { year: number; month: number; from: number; to: number } | null;
};
export type CostHistory = { products: CostSeries[]; materials: CostSeries[] };

type Point = { year: number; month: number; cost: number; price: number | null; perRecipe: number | null };

const average = (list: number[]) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : null);

function toSeries(key: string, label: string, unit: string, byMonth: Map<string, Point>): CostSeries {
  const points = [...byMonth.values()].sort((a, b) => a.year - b.year || a.month - b.month);
  const last = points[points.length - 1];
  const years: CostYear[] = [];
  for (let year = points[0].year; year <= last.year; year++) {
    const own = points.filter((p) => p.year === year);
    years.push({
      year,
      cost: average(own.map((p) => p.cost)),
      price: average(own.flatMap((p) => (p.price === null ? [] : [p.price]))),
      months: own.length,
    });
  }
  const counted = points.filter((p) => p.perRecipe !== null);
  const at = counted.findLastIndex((p, i) => i > 0 && p.perRecipe !== counted[i - 1].perRecipe);
  return {
    key,
    label,
    unit,
    years,
    last: { year: last.year, month: last.month, cost: last.cost, price: last.price },
    recount: at < 0 ? null : { year: counted[at].year, month: counted[at].month, from: counted[at - 1].perRecipe!, to: counted[at].perRecipe! },
  };
}

// One series per product and per material. A month the web has its own number
// for uses that one, like the sales archive. Longest history first; the order
// of the file breaks ties.
export function costHistory(archive: CostMonth[], web: CostMonth[]): CostHistory {
  const products = new Map<string, { label: string; unit: string; points: Map<string, Point> }>();
  const materials: typeof products = new Map();
  const add = (to: typeof products, key: string, label: string, unit: string, p: Point) => {
    const s = to.get(key) ?? { label, unit, points: new Map<string, Point>() };
    s.points.set(ymKey(p.year, p.month), p);
    to.set(key, s);
  };
  for (const m of [...archive, ...web]) {
    const at = { year: m.year, month: m.month };
    for (const p of m.products)
      add(products, `${p.flavor}|${p.size}`, p.flavor, p.size, { ...at, cost: p.hpp, price: p.price ?? null, perRecipe: p.perRecipe ?? null });
    for (const p of m.materials) add(materials, `${p.name}|${p.unit}`, p.name, p.unit, { ...at, cost: p.price, price: null, perRecipe: null });
  }
  const list = (from: typeof products) =>
    [...from]
      .map(([key, s]) => toSeries(key, s.label, s.unit, s.points))
      .filter((s) => s.years.length > 1)
      .sort((a, b) => b.years.length - a.years.length);
  return { products: list(products), materials: list(materials) };
}
