import { monthLabel } from "@/lib/months";
import { loadInputReports, type InputReport } from "@/lib/sales-analytics";
import { loadArchive } from "@/lib/archive/data";
import { seasonForecast, type MonthValue } from "@/lib/season-forecast";

// =============================================================================
// PRODUCTION PLAN — deterministic, does NOT use AI.
// Forecasts next month's QUANTITY (pieces) to produce, per flavor and per size,
// from all sales reports. AI only narrates the result (see production-insight).
//
// Method: with enough history the total follows the Lebaran season (see
// season-forecast.ts), divided over flavors and sizes by what sold in the last
// twelve months. With a short history: for each flavor/size we build a monthly quantity series (0 for months
// with no sales) and fit a least-squares line, same as the revenue forecast in
// sales-analytics. With a single month there is no trend, so we fall back to
// that month's actual quantity.
// =============================================================================

export type PlanItem = {
  name: string;
  recommended: number; // forecast qty for next month (pieces)
  lastMonth: number; // qty sold in the most recent month
  average: number; // mean monthly qty (rounded)
};

// Planned quantity of one product (flavor + size).
export type ProductPlanItem = { flavor: string; size: string; recommended: number };

const RECENT_MONTHS = 3;
const MIX_MONTHS = 12; // flavors and sizes in the seasonal plan
const OUTLOOK_MONTHS = 4;

export type ProductionPlan = {
  monthCount: number;
  nextLabel: string | null; // e.g. "Agustus 2026"
  basis: "season" | "trend" | "single-month" | "none";
  byFlavor: PlanItem[];
  bySize: PlanItem[];
  byProduct: ProductPlanItem[]; // each flavor's forecast split by size
  recentByProduct: ProductPlanItem[]; // plain monthly average of recent months
  outlook: { label: string; qty: number }[]; // the months ahead; empty without a season
  totalRecommended: number; // total pieces for next month
  totalLastMonth: number;
};

const avg = (xs: number[]) =>
  xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;

function nextPeriod(year: number, month: number) {
  return month === 12 ? { year: year + 1, month: 1 } : { year, month: month + 1 };
}

// Least-squares slope/intercept over the series index (0,1,2,…).
function linreg(y: number[]): { slope: number; intercept: number } {
  const n = y.length;
  const xs = y.map((_, i) => i);
  const mx = avg(xs);
  const my = avg(y);
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    num += (xs[i] - mx) * (y[i] - my);
    den += (xs[i] - mx) ** 2;
  }
  const slope = den === 0 ? 0 : num / den;
  return { slope, intercept: my - slope * mx };
}

// Forecast the next value of a monthly series (never negative; whole pieces).
function forecastQty(series: number[]): number {
  if (series.length === 0) return 0;
  if (series.length === 1) return Math.round(series[0]);
  const { slope, intercept } = linreg(series);
  return Math.max(0, Math.round(slope * series.length + intercept));
}

const byRecommended = (a: PlanItem, b: PlanItem) => b.recommended - a.recommended || b.average - a.average;

function buildItems(
  keys: string[],
  seriesByKey: Map<string, number[]>
): PlanItem[] {
  return keys
    .map((name) => {
      const series = seriesByKey.get(name) ?? [];
      return {
        name,
        recommended: forecastQty(series),
        lastMonth: series.length ? series[series.length - 1] : 0,
        average: Math.round(avg(series)),
      };
    })
    .sort(byRecommended);
}

// Split a whole number by weight so the parts add up exactly to `total`
// (largest remainder).
function allocate(total: number, weights: Map<string, number>) {
  const entries = [...weights].filter(([, w]) => w > 0);
  const sum = entries.reduce((s, [, w]) => s + w, 0);
  if (sum === 0) return [];
  const parts = entries.map(([key, w]) => {
    const exact = (total * w) / sum;
    return { key, qty: Math.floor(exact), rest: exact - Math.floor(exact) };
  });
  let left = total - parts.reduce((s, p) => s + p.qty, 0);
  for (const p of [...parts].sort((a, b) => b.rest - a.rest)) {
    if (left <= 0) break;
    p.qty++;
    left--;
  }
  return parts;
}

// Size mix of a flavor over the given months.
function sizeMix(
  months: { byProduct: Map<string, Map<string, number>> }[],
  flavor: string
) {
  const mix = new Map<string, number>();
  for (const m of months) {
    for (const [size, qty] of m.byProduct.get(flavor) ?? []) {
      mix.set(size, (mix.get(size) ?? 0) + qty);
    }
  }
  return mix;
}

// `older`: monthly quantities of the years before the detailed reports. Months
// that have a report always use the report.
export function computeProductionPlan(reports: InputReport[], older: MonthValue[] = []): ProductionPlan {
  // Aggregate quantity per month, per flavor, and per size.
  const monthMap = new Map<
    string,
    {
      year: number;
      month: number;
      byFlavor: Map<string, number>;
      bySize: Map<string, number>;
      byProduct: Map<string, Map<string, number>>; // flavor -> size -> qty
    }
  >();

  for (const r of reports) {
    const key = `${r.periodYear}-${String(r.periodMonth).padStart(2, "0")}`;
    let m = monthMap.get(key);
    if (!m) {
      m = {
        year: r.periodYear,
        month: r.periodMonth,
        byFlavor: new Map(),
        bySize: new Map(),
        byProduct: new Map(),
      };
      monthMap.set(key, m);
    }
    for (const rec of r.records) {
      m.byFlavor.set(rec.flavor, (m.byFlavor.get(rec.flavor) ?? 0) + rec.qty);
      m.bySize.set(rec.size, (m.bySize.get(rec.size) ?? 0) + rec.qty);
      let mix = m.byProduct.get(rec.flavor);
      if (!mix) {
        mix = new Map();
        m.byProduct.set(rec.flavor, mix);
      }
      mix.set(rec.size, (mix.get(rec.size) ?? 0) + rec.qty);
    }
  }

  const monthKeys = [...monthMap.keys()].sort();
  const monthCount = monthKeys.length;

  const empty: ProductionPlan = {
    monthCount,
    nextLabel: null,
    basis: "none",
    byFlavor: [],
    bySize: [],
    byProduct: [],
    recentByProduct: [],
    outlook: [],
    totalRecommended: 0,
    totalLastMonth: 0,
  };
  if (monthCount === 0) return empty;

  // Every flavor/size that ever appeared, aligned to the chronological months.
  const flavorNames = new Set<string>();
  const sizeNames = new Set<string>();
  for (const k of monthKeys) {
    const m = monthMap.get(k)!;
    for (const f of m.byFlavor.keys()) flavorNames.add(f);
    for (const s of m.bySize.keys()) sizeNames.add(s);
  }

  const flavorSeries = new Map<string, number[]>();
  const sizeSeries = new Map<string, number[]>();
  for (const name of flavorNames) {
    flavorSeries.set(
      name,
      monthKeys.map((k) => monthMap.get(k)!.byFlavor.get(name) ?? 0)
    );
  }
  for (const name of sizeNames) {
    sizeSeries.set(
      name,
      monthKeys.map((k) => monthMap.get(k)!.bySize.get(name) ?? 0)
    );
  }

  let byFlavor = buildItems([...flavorNames], flavorSeries);
  let bySize = buildItems([...sizeNames], sizeSeries);

  // Split each flavor's forecast using its size mix in the recent months, or in
  // all months when it wasn't sold recently.
  const months = monthKeys.map((k) => monthMap.get(k)!);
  const recentMonths = months.slice(-RECENT_MONTHS);
  const recentByProduct = byFlavor.flatMap(({ name }) =>
    [...sizeMix(recentMonths, name)].map(([size, qty]) => ({
      flavor: name,
      size,
      recommended: Math.max(0, Math.round(qty / recentMonths.length)),
    }))
  );

  // The coming months from the whole history, archive included.
  const last = monthMap.get(monthKeys[monthKeys.length - 1])!;
  const history: MonthValue[] = months.map((m) => ({
    year: m.year,
    month: m.month,
    value: [...m.byFlavor.values()].reduce((a, b) => a + b, 0),
  }));
  const detailed = new Set(history.map((h) => `${h.year}-${h.month}`));
  history.push(...older.filter((o) => !detailed.has(`${o.year}-${o.month}`)));
  const outlook: { label: string; qty: number }[] = [];
  for (let i = 0, at = nextPeriod(last.year, last.month); i < OUTLOOK_MONTHS; i++, at = nextPeriod(at.year, at.month)) {
    const qty = seasonForecast(history, at);
    if (qty === null) break;
    outlook.push({ label: monthLabel(at.month, at.year), qty });
  }

  const seasonal = outlook.length > 0;
  const mixMonths = seasonal ? months.slice(-MIX_MONTHS) : recentMonths;
  if (seasonal) {
    const share = new Map([...flavorNames].map((f) => [f, mixMonths.reduce((s, m) => s + (m.byFlavor.get(f) ?? 0), 0)]));
    const parts = new Map(allocate(outlook[0].qty, share).map((p) => [p.key, p.qty]));
    byFlavor = byFlavor.map((i) => ({ ...i, recommended: parts.get(i.name) ?? 0 })).sort(byRecommended);
  }

  const byProduct = byFlavor.flatMap(({ name, recommended }) => {
    const recent = allocate(recommended, sizeMix(mixMonths, name));
    const parts = recent.length
      ? recent
      : allocate(recommended, sizeMix(months, name));
    return parts
      .filter((p) => p.qty > 0)
      .map((p) => ({ flavor: name, size: p.key, recommended: p.qty }));
  });

  if (seasonal) {
    const perSize = new Map<string, number>();
    for (const p of byProduct) perSize.set(p.size, (perSize.get(p.size) ?? 0) + p.recommended);
    bySize = bySize.map((i) => ({ ...i, recommended: perSize.get(i.name) ?? 0 })).sort(byRecommended);
  }

  const np = nextPeriod(last.year, last.month);

  return {
    monthCount,
    nextLabel: monthLabel(np.month, np.year),
    basis: seasonal ? "season" : monthCount >= 2 ? "trend" : "single-month",
    byFlavor,
    bySize,
    byProduct,
    recentByProduct,
    outlook,
    totalRecommended: byFlavor.reduce((s, i) => s + i.recommended, 0),
    totalLastMonth: byFlavor.reduce((s, i) => s + i.lastMonth, 0),
  };
}

// Load all reports and compute the plan. Used by the page and the AI action.
export async function getProductionPlan(): Promise<ProductionPlan> {
  const [reports, archive] = await Promise.all([loadInputReports(), loadArchive()]);
  const older = archive.map((a) => ({
    year: a.year,
    month: a.month,
    value: Object.values(a.sizeQty ?? {}).reduce((s, q) => s + q, 0),
  }));
  return computeProductionPlan(reports, older);
}
