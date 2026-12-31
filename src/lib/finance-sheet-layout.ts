// Layout of the yearly "Keuangan" Google Sheets book the web writes. A
// read-only copy of the web's books, laid out like a financial report:
//   • "Ringkasan"   – the year on one screen: sales, profit, cash, piutang, stock
//   • "Laba Rugi"   – monthly income statement; subtotals are live formulas
//   • "Kas"         – month-end balance, money in and money out per source
//   • "Piutang"     – what each shop owed at the end of every month
// Data tabs (header on row 1, one full row per item, no totals; filterable):
//   • "Mutasi Kas"  – every movement of money, from every source
//   • "Buku Kas"    – the cash book's spending entries
// Amounts in report tabs are "dalam Rupiah": negatives in brackets, 0 as "-".

import { MONTH_NAMES } from "@/lib/months";
import type { YearView } from "@/lib/history";
import type { MonthResult } from "@/lib/profit";
import { gridBlock, gridHeader, GRID_WIDTHS } from "@/lib/sheet-grid";
import {
  ACC,
  blank,
  colName,
  dateCell,
  DEBT_FG,
  ensureTabs,
  formula,
  GRAND_TOTAL,
  headerRow,
  mix,
  NOTE,
  num,
  PCT,
  DECIMAL,
  RP,
  SECTION,
  str,
  SUBTOTAL,
  text,
  TITLE,
  type Cell,
  type Column,
  type ExistingTab,
  type Format,
  type TabContent,
} from "@/lib/sheet-format";

export type FinanceFlow = { date: string; source: string; label: string; amount: number };
export type FinanceExpense = {
  date: string;
  group: string; // "Usaha" | "Rumah tangga"
  category: string;
  name: string;
  qty: number | null;
  unitPrice: number | null;
  amount: number;
  note: string;
};
export type FinanceBook = {
  year: number;
  stamp: string;
  profit: MonthResult[]; // started months only
  unvalued: number;
  goodsUnvalued: number;
  cash: YearView[]; // saldo, masuk, keluar (empty without an opening balance)
  debt: YearView[]; // sisa piutang per shop
  flows: FinanceFlow[];
  expenses: FinanceExpense[];
};

export const FINANCE_TAB = {
  summary: "Ringkasan",
  profit: "Laba Rugi",
  cash: "Kas",
  debt: "Piutang",
  flows: "Mutasi Kas",
  expenses: "Buku Kas",
} as const;

export const FINANCE_TABS = [
  { title: FINANCE_TAB.summary, sheetId: 3000 },
  { title: FINANCE_TAB.profit, sheetId: 3001 },
  { title: FINANCE_TAB.cash, sheetId: 3002 },
  { title: FINANCE_TAB.debt, sheetId: 3003 },
  { title: FINANCE_TAB.flows, sheetId: 3004 },
  { title: FINANCE_TAB.expenses, sheetId: 3005 },
] as const;

const periodNote = (book: FinanceBook) =>
  `Periode 1 Januari – 31 Desember ${book.year} · dalam Rupiah · diperbarui ${book.stamp}`;
const BOLD: Format = { textFormat: { bold: true } };
const monthName = (iso: string) => MONTH_NAMES[Number(iso.slice(5, 7)) - 1];

// ---- Laba Rugi ---------------------------------------------------------------

type Line = { label: string; pick: (r: MonthResult) => number; hideZero?: boolean };

// The income statement, with every subtotal as a formula over the lines above
// it so the owner (or an accountant) can check the arithmetic in the sheet.
export function profitRows(book: FinanceBook): Cell[][] {
  const rows: Cell[][] = [[str(`Laporan Laba Rugi ${book.year}`, TITLE)], [str(periodNote(book), NOTE)], []];
  rows.push(gridHeader("Uraian", `Total ${book.year}`));
  if (book.profit.length === 0) {
    rows.push([str("Belum ada bulan yang berjalan di tahun ini.", NOTE)]);
    return rows;
  }
  const byMonth = new Map(book.profit.map((r) => [r.month, r]));
  const lineOf = (key: "business" | "household", label: string) => (r: MonthResult) =>
    r[key].find((l) => l.label === label)?.amount ?? 0;
  const shown = (lines: Line[]) => lines.filter((l) => !l.hideZero || book.profit.some((r) => l.pick(r) !== 0));
  const at = () => rows.length + 1;

  // A row of monthly values (blank for months that haven't started) + total.
  const valueRow = (label: string, pick: (r: MonthResult) => number, fmt: Format = ACC, labelFmt: Format = {}) => {
    const r = at();
    rows.push([
      str(label, labelFmt),
      ...Array.from({ length: 12 }, (_, i) => {
        const m = byMonth.get(i + 1);
        return m ? num(pick(m), fmt) : blank(fmt);
      }),
      formula(`=SUM(B${r}:M${r})`, mix(fmt, BOLD)),
    ]);
    return r;
  };
  // A row whose every month is `expr(column)`, e.g. "B6-B12".
  const formulaRow = (label: string, expr: (c: string) => string, fmt: Format) => {
    const r = at();
    rows.push([
      str(label, fmt),
      ...Array.from({ length: 12 }, (_, i) => (byMonth.has(i + 1) ? formula(`=${expr(colName(i + 1))}`, mix(ACC, fmt)) : blank(fmt))),
      formula(`=${expr("N")}`, mix(ACC, fmt)),
    ]);
    return r;
  };
  const section = (label: string) => rows.push([str(label, SECTION), ...Array.from({ length: 13 }, () => blank(SECTION))]);
  const sumOf = (from: number, to: number) => (c: string) => (to >= from ? `SUM(${c}${from}:${c}${to})` : "0");

  section("Pendapatan");
  const sales = valueRow("Penjualan", (r) => r.sales);

  section("Beban usaha");
  const business = shown((book.profit[0]?.business ?? []).map((l) => ({ label: l.label, pick: lineOf("business", l.label), hideZero: true })));
  const bFirst = at();
  for (const l of business) valueRow(`   ${l.label}`, l.pick);
  const businessTotal = formulaRow("Jumlah beban usaha", sumOf(bFirst, at() - 1), SUBTOTAL);

  section("Perubahan persediaan");
  const material = valueRow("   Kenaikan (penurunan) persediaan bahan", (r) => r.materialClose - r.materialOpen);
  const goods = valueRow("   Kenaikan (penurunan) persediaan barang jadi", (r) => r.goodsClose - r.goodsOpen);

  const operating = formulaRow("LABA USAHA", (c) => `${c}${sales}-${c}${businessTotal}+${c}${material}+${c}${goods}`, GRAND_TOTAL);
  // Margin: written as values, a formula would divide by zero in quiet months.
  rows.push([
    str("   Margin laba usaha (% dari penjualan)", NOTE),
    ...Array.from({ length: 12 }, (_, i) => {
      const m = byMonth.get(i + 1);
      return m && m.sales > 0 ? num(m.operating / m.sales, mix(PCT, NOTE)) : blank();
    }),
    (() => {
      const s = book.profit.reduce((t, r) => t + r.sales, 0);
      const o = book.profit.reduce((t, r) => t + r.operating, 0);
      return s > 0 ? num(o / s, mix(PCT, NOTE, BOLD)) : blank();
    })(),
  ]);
  rows.push([]);

  section("Di luar usaha");
  const otherIn = valueRow("   Pemasukan lain", (r) => r.otherIn);
  const otherOut = valueRow("   Pengeluaran lain", (r) => r.otherOut);
  section("Pengeluaran rumah tangga");
  const household = shown((book.profit[0]?.household ?? []).map((l) => ({ label: l.label, pick: lineOf("household", l.label), hideZero: true })));
  const hFirst = at();
  for (const l of household) valueRow(`   ${l.label}`, l.pick);
  const householdTotal = formulaRow("Jumlah rumah tangga", sumOf(hFirst, at() - 1), SUBTOTAL);

  formulaRow(
    "SISA (setelah rumah tangga)",
    (c) => `${c}${operating}+${c}${otherIn}-${c}${otherOut}-${c}${householdTotal}`,
    GRAND_TOTAL
  );

  rows.push(
    [],
    [str("Catatan", { textFormat: { bold: true } })],
    [str("• Laba usaha = penjualan − beban usaha + perubahan nilai persediaan (metode periodik).", NOTE)],
    [str("• Belanja bahan dicatat sebagai beban saat dibeli; yang masih tersisa di gudang dikembalikan lewat baris persediaan.", NOTE)],
    [str("• Persediaan bahan dinilai dengan harga rata-rata saat itu; barang jadi dengan HPP sekarang.", NOTE)],
    [str("• \"Penyesuaian saldo\" di Kas tidak masuk laba rugi.", NOTE)]
  );
  if (book.unvalued > 0 || book.goodsUnvalued > 0) {
    const parts = [
      book.unvalued > 0 ? `${book.unvalued} bahan belum punya harga` : "",
      book.goodsUnvalued > 0 ? `${book.goodsUnvalued.toLocaleString("id-ID")} pcs barang jadi belum punya HPP` : "",
    ].filter(Boolean);
    rows.push([str(`• Perhatian: ${parts.join(" dan ")}, nilainya belum ikut dihitung.`, text(DEBT_FG, { italic: true }))]);
  }
  return rows;
}

// ---- Ringkasan ---------------------------------------------------------------

const lastOf = (view: YearView | undefined, month: number): number | null => {
  if (!view || view.rows.length === 0) return null;
  const vals = view.rows.map((r) => r.values[month - 1]);
  return vals.every((v) => v === null) ? null : vals.reduce<number>((s, v) => s + (v ?? 0), 0);
};

export function summaryRows(book: FinanceBook): Cell[][] {
  const rows: Cell[][] = [[str(`Ringkasan Keuangan ${book.year}`, TITLE)], [str(periodNote(book), NOTE)], []];
  rows.push(gridHeader("Uraian", "Tahun ini"));
  const byMonth = new Map(book.profit.map((r) => [r.month, r]));
  type Spec = { label: string; value: (m: number) => number | null; total: "sum" | "last" | "ratio"; fmt?: Format; strong?: boolean };
  const saldo = book.cash.find((v) => v.key === "saldo");
  const piutang = book.debt[0];
  const profitOf = (pick: (r: MonthResult) => number) => (m: number) => {
    const r = byMonth.get(m);
    return r ? pick(r) : null;
  };
  const specs: Spec[] = [
    { label: "Penjualan", value: profitOf((r) => r.sales), total: "sum", strong: true },
    { label: "Beban usaha", value: profitOf((r) => r.businessTotal), total: "sum" },
    { label: "Laba usaha", value: profitOf((r) => r.operating), total: "sum", strong: true },
    { label: "Margin laba usaha", value: profitOf((r) => (r.sales > 0 ? r.operating / r.sales : NaN)), total: "ratio", fmt: PCT },
    { label: "Pengeluaran rumah tangga", value: profitOf((r) => r.householdTotal), total: "sum" },
    { label: "Sisa (setelah rumah tangga)", value: profitOf((r) => r.net), total: "sum", strong: true },
    { label: "Kas akhir bulan", value: (m) => lastOf(saldo, m), total: "last" },
    { label: "Sisa piutang akhir bulan", value: (m) => lastOf(piutang, m), total: "last" },
    { label: "Nilai persediaan bahan akhir bulan", value: profitOf((r) => r.materialClose), total: "last" },
    { label: "Nilai barang jadi akhir bulan", value: profitOf((r) => r.goodsClose), total: "last" },
  ];
  for (const s of specs) {
    const fmt = s.fmt ?? ACC;
    const labelFmt = s.strong ? BOLD : {};
    const values = Array.from({ length: 12 }, (_, i) => s.value(i + 1));
    const cells: Cell[] = [str(s.label, labelFmt)];
    for (const v of values) cells.push(v === null || Number.isNaN(v) ? blank() : num(v, mix(fmt, labelFmt)));
    let total: number | null = null;
    if (s.total === "sum") total = values.some((v) => v !== null) ? values.reduce<number>((t, v) => t + (v ?? 0), 0) : null;
    else if (s.total === "last") total = [...values].reverse().find((v) => v !== null) ?? null;
    else {
      const sales = book.profit.reduce((t, r) => t + r.sales, 0);
      total = sales > 0 ? book.profit.reduce((t, r) => t + r.operating, 0) / sales : null;
    }
    cells.push(total === null ? blank() : num(total, mix(fmt, BOLD)));
    rows.push(cells);
  }
  rows.push(
    [],
    [str("Rincian ada di tab Laba Rugi, Kas dan Piutang. Data mentahnya di tab Mutasi Kas dan Buku Kas.", NOTE)],
    [str("File ini salinan dari web. Ubah datanya di web; file ini ikut diperbarui otomatis.", NOTE)]
  );
  return rows;
}

// ---- Kas, Piutang --------------------------------------------------------------

export function cashRows(book: FinanceBook): Cell[][] {
  const rows: Cell[][] = [[str(`Kas ${book.year}`, TITLE)], [str(periodNote(book), NOTE)], []];
  if (book.cash.length === 0) {
    rows.push([str("Saldo awal Kas belum diisi. Isi di menu Kas di web.", NOTE)]);
    return rows;
  }
  const titles: Record<string, string> = { saldo: "Kas akhir bulan", masuk: "Uang masuk", keluar: "Uang keluar" };
  for (const v of book.cash) gridBlock(rows, v, titles[v.key] ?? v.label, "");
  rows.push([str("Semua uang usaha (laci, bank, dompet digital) dihitung sebagai satu Kas.", NOTE)]);
  return rows;
}

export function debtRows(book: FinanceBook): Cell[][] {
  const rows: Cell[][] = [[str(`Piutang per Akhir Bulan ${book.year}`, TITLE)], [str(periodNote(book), NOTE)], []];
  for (const v of book.debt) gridBlock(rows, v, "Sisa piutang per toko");
  return rows;
}

// ---- data tabs ---------------------------------------------------------------

export const FLOW_COLUMNS: Column[] = [
  { title: "Tanggal", width: 100 },
  { title: "Bulan", width: 100 },
  { title: "Sumber", width: 140 },
  { title: "Keterangan", width: 280 },
  { title: "Masuk", width: 130 },
  { title: "Keluar", width: 130 },
];

export function flowRows(book: FinanceBook): Cell[][] {
  const rows: Cell[][] = [headerRow(FLOW_COLUMNS)];
  for (const f of book.flows) {
    rows.push([
      dateCell(f.date),
      str(monthName(f.date)),
      str(f.source),
      str(f.label),
      f.amount > 0 ? num(f.amount, RP) : blank(),
      f.amount < 0 ? num(-f.amount, RP) : blank(),
    ]);
  }
  return rows;
}

export const EXPENSE_COLUMNS: Column[] = [
  { title: "Tanggal", width: 100 },
  { title: "Bulan", width: 100 },
  { title: "Kelompok", width: 110 },
  { title: "Kategori", width: 170 },
  { title: "Uraian", width: 220 },
  { title: "Jumlah", width: 80 },
  { title: "Harga Satuan", width: 120 },
  { title: "Nominal", width: 130 },
  { title: "Keterangan", width: 240 },
];

export function expenseRows(book: FinanceBook): Cell[][] {
  const rows: Cell[][] = [headerRow(EXPENSE_COLUMNS)];
  for (const e of book.expenses) {
    rows.push([
      dateCell(e.date),
      str(monthName(e.date)),
      str(e.group),
      str(e.category),
      str(e.name),
      e.qty === null ? blank() : num(e.qty, DECIMAL),
      e.unitPrice === null ? blank() : num(e.unitPrice, RP),
      num(e.amount, RP),
      str(e.note, { wrapStrategy: "WRAP" }),
    ]);
  }
  return rows;
}

// ---- tabs ----------------------------------------------------------------------

const widths = (cols: Column[]) => cols.map((c) => c.width);

export function financeTabs(book: FinanceBook): Map<string, TabContent> {
  return new Map<string, TabContent>([
    [FINANCE_TAB.summary, { rows: summaryRows(book), widths: GRID_WIDTHS, frozenRows: 4, frozenColumns: 1, filter: false }],
    [FINANCE_TAB.profit, { rows: profitRows(book), widths: GRID_WIDTHS, frozenRows: 4, frozenColumns: 1, filter: false }],
    [FINANCE_TAB.cash, { rows: cashRows(book), widths: GRID_WIDTHS, frozenRows: 0, frozenColumns: 1, filter: false }],
    [FINANCE_TAB.debt, { rows: debtRows(book), widths: GRID_WIDTHS, frozenRows: 0, frozenColumns: 1, filter: false }],
    [FINANCE_TAB.flows, { rows: flowRows(book), widths: widths(FLOW_COLUMNS), frozenRows: 1, filter: true }],
    [FINANCE_TAB.expenses, { rows: expenseRows(book), widths: widths(EXPENSE_COLUMNS), frozenRows: 1, filter: true }],
  ]);
}

// Files made while the tab was still called "Kas & Bank" get it renamed.
const OLD_CASH_TAB = "Kas & Bank";
export function financeEnsureTabs(existing: ExistingTab[]) {
  const old = existing.some((t) => t.title === FINANCE_TAB.cash) ? undefined : existing.find((t) => t.title === OLD_CASH_TAB);
  if (!old) return ensureTabs(existing, FINANCE_TABS);
  const renamed = { ...old, title: FINANCE_TAB.cash };
  const { requests, ids } = ensureTabs(existing.map((t) => (t === old ? renamed : t)), FINANCE_TABS);
  const rename = { updateSheetProperties: { properties: { sheetId: old.sheetId, title: FINANCE_TAB.cash }, fields: "title" } };
  return { requests: [rename, ...requests], ids };
}
