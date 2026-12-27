import { describe, expect, it } from "vitest";
import { monthResult, type MonthResult } from "./profit";
import type { YearView } from "./history";
import { colName, ensureTabs, PROTECTION_NOTE, type Cell } from "./sheet-format";
import { gridBlock } from "./sheet-grid";
import { cashRows, FINANCE_TABS, financeEnsureTabs, flowRows, profitRows, summaryRows, type FinanceBook } from "./finance-sheet-layout";
import { priceRows, purchaseRows, recipeRows, type HppBook } from "./hpp-sheet-layout";

// ---- a tiny spreadsheet: enough to check the formulas the books write ------

const colIndex = (letters: string) => [...letters].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;

function evaluate(rows: Cell[][], ref: string, seen = new Set<string>()): number {
  const m = /^([A-Z]+)(\d+)$/.exec(ref)!;
  const cell = rows[Number(m[2]) - 1]?.[colIndex(m[1])];
  const v = cell?.userEnteredValue;
  if (!v) return 0;
  if ("numberValue" in v) return Number(v.numberValue);
  if ("stringValue" in v) return 0;
  if (seen.has(ref)) throw new Error(`cycle at ${ref}`);
  seen.add(ref);
  let expr = String(v.formulaValue).slice(1);
  expr = expr.replace(/SUM\(([A-Z]+)(\d+):([A-Z]+)(\d+)\)/g, (_, c1, r1, c2, r2) => {
    let s = 0;
    for (let c = colIndex(c1); c <= colIndex(c2); c++)
      for (let r = Number(r1); r <= Number(r2); r++) s += evaluate(rows, `${colName(c)}${r}`, new Set(seen));
    return `(${s})`;
  });
  expr = expr.replace(/\b([A-Z]+\d+)\b/g, (r) => `(${evaluate(rows, r, new Set(seen))})`);
  return Function(`return (${expr});`)() as number;
}

const findRow = (rows: Cell[][], label: string) => rows.findIndex((r) => r[0]?.userEnteredValue?.stringValue === label) + 1;
const textAt = (rows: Cell[][], ref: string) => {
  const m = /^([A-Z]+)(\d+)$/.exec(ref)!;
  return rows[Number(m[2]) - 1]?.[colIndex(m[1])]?.userEnteredValue?.stringValue;
};

// ---- fixtures -------------------------------------------------------------------

const month = (m: number, over: Partial<Parameters<typeof monthResult>[0]> = {}): MonthResult =>
  monthResult({
    month: m,
    sales: 10_000_000,
    business: [
      { label: "Belanja bahan (stok)", amount: 4_000_000 },
      { label: "Upah", amount: 2_000_000 },
      { label: "Kosong", amount: 0 },
    ],
    household: [{ label: "Dapur", amount: 500_000 }],
    otherIn: 100_000,
    otherOut: 50_000,
    materialOpen: 1_000_000,
    materialClose: 1_300_000,
    goodsOpen: 200_000,
    goodsClose: 150_000,
    ...over,
  });

const saldo: YearView = {
  key: "saldo",
  label: "Kas akhir bulan",
  rows: [{ label: "Kas", values: [1500, 2000, ...Array(10).fill(null)] }],
  format: "rp",
  total: "last",
};

const masuk: YearView = {
  key: "masuk",
  label: "Uang masuk",
  rows: [
    { label: "Penjualan", values: [1000, 700, ...Array(10).fill(null)] },
    { label: "Pelunasan piutang", values: [500, 0, ...Array(10).fill(null)] },
  ],
  format: "rp",
  total: "sum",
  footer: "Total masuk",
};

const finance: FinanceBook = {
  year: 2027,
  stamp: "1 Jan 2027 08.00 WIB",
  profit: [month(1), month(2, { sales: 8_000_000, otherIn: 0 })],
  unvalued: 0,
  goodsUnvalued: 0,
  cash: [saldo, masuk],
  debt: [],
  flows: [
    { date: "2027-01-05", source: "Penjualan", label: "Toko A", amount: 250_000 },
    { date: "2027-01-06", source: "Buku Kas", label: "Gas", amount: -40_000 },
  ],
  expenses: [],
};

describe("Laba Rugi", () => {
  const rows = profitRows(finance);

  it("subtotals are formulas that add up to the web's numbers, every month and the year", () => {
    const op = findRow(rows, "LABA USAHA");
    const net = findRow(rows, "SISA (setelah rumah tangga)");
    for (const [i, r] of finance.profit.entries()) {
      const c = colName(i + 1);
      expect(evaluate(rows, `${c}${op}`)).toBe(r.operating);
      expect(evaluate(rows, `${c}${net}`)).toBe(r.net);
    }
    expect(evaluate(rows, `N${op}`)).toBe(finance.profit.reduce((s, r) => s + r.operating, 0));
    expect(evaluate(rows, `N${net}`)).toBe(finance.profit.reduce((s, r) => s + r.net, 0));
  });

  it("lists cost lines under their section, hides lines that stay zero, leaves future months blank", () => {
    expect(findRow(rows, "   Upah")).toBeGreaterThan(findRow(rows, "Beban usaha"));
    expect(findRow(rows, "   Kosong")).toBe(0);
    const sales = findRow(rows, "Penjualan");
    expect(rows[sales - 1][3].userEnteredValue).toBeUndefined(); // March
  });

  it("reports in Rupiah with brackets for negatives and a double rule under the result", () => {
    const net = rows[findRow(rows, "SISA (setelah rumah tangga)") - 1];
    expect(JSON.stringify(net[1].userEnteredFormat)).toContain('#,##0;(#,##0);\\"-\\"');
    expect(JSON.stringify(net[0].userEnteredFormat)).toContain("DOUBLE");
  });

  it("says so when no month has started", () => {
    const empty = profitRows({ ...finance, profit: [] });
    expect(empty.at(-1)![0].userEnteredValue?.stringValue).toMatch(/Belum ada bulan/);
  });
});

describe("Ringkasan and Kas", () => {
  it("summary: totals per year, balances as the latest month", () => {
    const rows = summaryRows(finance);
    expect(evaluate(rows, `N${findRow(rows, "Penjualan")}`)).toBe(18_000_000);
    expect(evaluate(rows, `N${findRow(rows, "Kas akhir bulan")}`)).toBe(2000);
    expect(evaluate(rows, `B${findRow(rows, "Kas akhir bulan")}`)).toBe(1500);
  });

  it("grid: total row sums each month and the year", () => {
    const rows = cashRows(finance);
    const foot = findRow(rows, "Total masuk");
    expect(evaluate(rows, `B${foot}`)).toBe(1500);
    expect(evaluate(rows, `C${foot}`)).toBe(700);
    expect(evaluate(rows, `N${foot}`)).toBe(2200);
    expect(evaluate(rows, `N${findRow(rows, "Kas")}`)).toBe(2000); // the latest month, not a sum
    expect(rows[foot - 1][3].userEnteredValue).toBeUndefined(); // March: nothing yet
  });

  it("grid: carried values are greyed, sum views total with a formula", () => {
    const rows: Cell[][] = [];
    gridBlock(
      rows,
      { key: "h", label: "Harga", rows: [{ label: "Gula", sub: "per kg", values: [10, 10, ...Array(10).fill(null)], carried: [false, true, ...Array(10).fill(false)] }], format: "rp", total: "sum" },
      "Harga"
    );
    const r = findRow(rows, "Gula (per kg)");
    expect(JSON.stringify(rows[r - 1][2].userEnteredFormat)).toContain('"italic":true');
    expect(JSON.stringify(rows[r - 1][1].userEnteredFormat)).not.toContain("italic");
    expect(evaluate(rows, `N${r}`)).toBe(20);
  });

  it("Mutasi Kas: money in and out in their own columns", () => {
    const rows = flowRows(finance);
    expect(rows).toHaveLength(3);
    expect(rows[1][4].userEnteredValue?.numberValue).toBe(250_000);
    expect(rows[2][5].userEnteredValue?.numberValue).toBe(40_000);
    expect(rows[2][4].userEnteredValue).toBeUndefined();
  });
});

// ---- HPP ------------------------------------------------------------------------

const hpp: HppBook = {
  year: 2027,
  stamp: "1 Jan 2027 08.00 WIB",
  monthly: [],
  materials: [],
  priceLists: ["Eceran (umum)", "Kulakan"],
  priceRows: [
    { flavor: "Rasa A", size: "250gr", netGrams: 250, hpp: 20_000, prices: [30_000, null] },
    { flavor: "Rasa A", size: "500gr", netGrams: 500, hpp: 40_000, prices: [38_000, 36_000] },
    { flavor: "Rasa B", size: "250gr", netGrams: 250, hpp: null, prices: [30_000, 28_000] },
  ],
  recipes: [
    {
      flavor: "Rasa A",
      yieldKg: 10,
      otherCost: 50_000,
      items: [
        { material: "Tepung", qty: 5, unit: "kg", price: 12_000, priceUnit: "kg", cost: 60_000 },
        { material: "Telur", qty: 500, unit: "gram", price: 30_000, priceUnit: "kg", cost: 15_000 },
      ],
    },
    { flavor: "Rasa B", yieldKg: 8, otherCost: 0, items: [{ material: "Wijen", qty: 1, unit: "kg", price: null, priceUnit: "kg", cost: null }] },
  ],
  packaging: [{ size: "250gr", items: [{ material: "Plastik", qty: 1, unit: "pcs", price: 500, priceUnit: "pcs", cost: 500 }] }],
  purchases: [{ date: "2027-02-03", material: "Tepung", kind: "Bahan", brand: "", supplier: "Toko X", qty: 25, unit: "kg", total: 300_000 }],
};

describe("HPP book", () => {
  it("Harga Jual & Untung: untung as formulas over the price and HPP", () => {
    const rows = priceRows(hpp);
    const first = rows.findIndex((r) => r[1]?.userEnteredValue?.stringValue === "250gr") + 1;
    expect(evaluate(rows, `F${first}`)).toBe(10_000); // 30.000 − 20.000
    expect(evaluate(rows, `G${first}`)).toBeCloseTo(0.5);
    expect(textAt(rows, `H${first}`)).toBe("-"); // no Kulakan price
    expect(evaluate(rows, `J${first + 1}`)).toBeCloseTo(-0.1); // 36.000 vs 40.000: a loss
    expect(JSON.stringify(rows[first][9].userEnteredFormat)).toContain('"bold":true'); // loss shown in bold red
    expect(textAt(rows, `D${first + 2}`)).toBe("belum lengkap");
    expect(rows[first][5].userEnteredValue).toBeDefined(); // row first+1 (0-based first)
    expect(rows[first + 1][5].userEnteredValue).toBeUndefined(); // Rasa B: no untung without HPP
  });

  it("Resep: total per batch and cost per kg are formulas over the lines", () => {
    const rows = recipeRows(hpp);
    const perKg = findRow(rows, "Biaya adonan per kg");
    expect(evaluate(rows, `F${perKg}`)).toBe(12_500); // (60.000 + 15.000 + 50.000) / 10
    const perKgB = rows.findIndex((r, i) => i >= perKg && r[0]?.userEnteredValue?.stringValue === "Biaya adonan per kg") + 1;
    expect(textAt(rows, `F${perKgB}`)).toBe("belum lengkap");
    expect(evaluate(rows, `F${findRow(rows, "Total kemasan per pcs")}`)).toBe(500);
  });

  it("Pembelian Bahan: price per unit worked out in the sheet", () => {
    const rows = purchaseRows(hpp);
    expect(evaluate(rows, "J2")).toBe(12_000);
    expect(textAt(rows, "B2")).toBe("Februari");
  });
});

describe("tabs", () => {
  it("a new file gets every tab, protected; the owner's own tabs stay", () => {
    const { requests, ids } = ensureTabs([{ sheetId: 0, title: "Sheet1" }], FINANCE_TABS);
    expect(ids.get("Ringkasan")).toBe(0);
    expect(requests.filter((r) => "addSheet" in r)).toHaveLength(FINANCE_TABS.length - 1);
    expect(requests.filter((r) => "addProtectedRange" in r)).toHaveLength(FINANCE_TABS.length);

    const again = ensureTabs(
      [...FINANCE_TABS.map((t) => ({ ...t, protections: [PROTECTION_NOTE] })), { sheetId: 9, title: "Catatan saya" }],
      FINANCE_TABS
    );
    expect(again.requests).toEqual([]);
    expect(again.ids.get("Catatan saya")).toBe(9);
  });

  it("the old \"Kas & Bank\" tab is renamed, not duplicated", () => {
    const old = FINANCE_TABS.map((t) => ({ ...t, title: t.title === "Kas" ? "Kas & Bank" : t.title, protections: [PROTECTION_NOTE] }));
    const { requests, ids } = financeEnsureTabs(old);
    const sheetId = old.find((t) => t.title === "Kas & Bank")!.sheetId;
    expect(requests).toEqual([{ updateSheetProperties: { properties: { sheetId, title: "Kas" }, fields: "title" } }]);
    expect(ids.get("Kas")).toBe(sheetId);
  });
});
