// Layout of the yearly "HPP" Google Sheets book the web writes (a read-only
// copy; recipes are kept out of the other books on purpose):
//   • "HPP per Bulan"       – dough cost per kg and HPP per piece, Jan..Des
//   • "Harga Jual & Untung" – today's HPP against every price list
//   • "Resep & Kemasan"     – each recipe and packaging, costed line by line
//   • "Harga Bahan"         – purchase price and stock of every material, Jan..Des
// Data tab (header on row 1, one full row per purchase; filterable):
//   • "Pembelian Bahan"
// Costs use the latest purchase price, like the HPP page on the web.

import { MONTH_NAMES } from "@/lib/months";
import type { YearView } from "@/lib/history";
import { gridBlock, GRID_WIDTHS } from "@/lib/sheet-grid";
import {
  ACC,
  blank,
  border,
  colName,
  dateCell,
  DEBT_FG,
  DECIMAL,
  ensureTabs,
  formula,
  GRAND_TOTAL,
  HEADER,
  HEADER_RIGHT,
  headerRow,
  mix,
  NOTE,
  num,
  PCT,
  RP,
  SUBTITLE,
  SUBTOTAL,
  str,
  text,
  TITLE,
  WARN_FG,
  PAID_FG,
  type Cell,
  type Column,
  type ExistingTab,
  type Format,
  type TabContent,
} from "@/lib/sheet-format";

export type CostedItem = {
  material: string;
  qty: number;
  unit: string;
  price: number | null; // per `priceUnit`, latest purchase
  priceUnit: string;
  cost: number | null; // null when the price is unknown or units don't match
};
export type HppRecipe = { flavor: string; yieldKg: number; otherCost: number; items: CostedItem[] };
export type HppPackaging = { size: string; items: CostedItem[] };
export type HppPriceRow = {
  flavor: string;
  size: string;
  netGrams: number | null;
  hpp: number | null;
  prices: (number | null)[]; // one per price list, in `priceLists` order
};
export type HppPurchase = {
  date: string;
  material: string;
  kind: string; // "Bahan" | "Kemasan"
  brand: string;
  supplier: string;
  qty: number;
  unit: string;
  total: number;
};
export type HppBook = {
  year: number;
  stamp: string;
  monthly: YearView[]; // hppViews: dough per kg, then one per size
  materials: YearView[]; // materialViews: harga, stok
  priceLists: string[];
  priceRows: HppPriceRow[];
  recipes: HppRecipe[];
  packaging: HppPackaging[];
  purchases: HppPurchase[];
};

export const HPP_TAB = {
  monthly: "HPP per Bulan",
  prices: "Harga Jual & Untung",
  recipes: "Resep & Kemasan",
  materials: "Harga Bahan",
  purchases: "Pembelian Bahan",
} as const;

export const HPP_TABS = [
  { title: HPP_TAB.monthly, sheetId: 4000 },
  { title: HPP_TAB.prices, sheetId: 4001 },
  { title: HPP_TAB.recipes, sheetId: 4002 },
  { title: HPP_TAB.materials, sheetId: 4003 },
  { title: HPP_TAB.purchases, sheetId: 4004 },
] as const;

const updated = (book: HppBook) => `Dalam Rupiah · diperbarui ${book.stamp}`;
const BOLD: Format = { textFormat: { bold: true } };

// ---- HPP per Bulan, Harga Bahan ----------------------------------------------

export function monthlyRows(book: HppBook): Cell[][] {
  const rows: Cell[][] = [
    [str(`HPP per Bulan ${book.year}`, TITLE)],
    [str(`${updated(book)} · resep sekarang dihitung dengan harga bahan terakhir di akhir tiap bulan`, NOTE)],
    [],
  ];
  if (book.monthly.length === 0) {
    rows.push([str("Belum ada resep. Isi dulu di menu Resep & HPP di web.", NOTE)]);
    return rows;
  }
  book.monthly.forEach((v, i) => {
    const title = i === 0 ? "Biaya adonan per kg" : `HPP per pcs · ${v.label}`;
    gridBlock(rows, v, title, i === 0 ? "Bahan resep + biaya lain, dibagi hasil adonan (kg)." : "Isi bersih × biaya adonan per kg + kemasan.");
  });
  rows.push([str("Kosong = harga bahan atau kemasan belum lengkap pada bulan itu.", NOTE)]);
  return rows;
}

export function materialRows(book: HppBook): Cell[][] {
  const rows: Cell[][] = [[str(`Harga & Stok Bahan ${book.year}`, TITLE)], [str(updated(book), NOTE)], []];
  const titles: Record<string, string> = { harga: "Harga beli per satuan", stok: "Stok akhir bulan" };
  const notes: Record<string, string> = {
    harga: "Rata-rata harga pembelian di bulan itu. Abu-abu miring = bulan itu tidak beli, jadi memakai harga bulan sebelumnya.",
    stok: "",
  };
  for (const v of book.materials) gridBlock(rows, v, titles[v.key] ?? v.label, notes[v.key] ?? "");
  if (book.materials.every((v) => v.rows.length === 0)) rows.push([str("Belum ada pembelian atau opname bahan.", NOTE)]);
  return rows;
}

// ---- Harga Jual & Untung -------------------------------------------------------

const markupFormat = (m: number): Format => (m < 0 ? text(DEBT_FG, { bold: true }) : m < 0.25 ? text(WARN_FG) : text(PAID_FG));

export function priceRows(book: HppBook): Cell[][] {
  const rows: Cell[][] = [
    [str("Harga Jual & Untung", TITLE)],
    [str(`${updated(book)} · untung (%) = (harga − HPP) ÷ HPP, cara hitung "untung dari modal"`, NOTE)],
    [],
  ];
  // Two header rows: price list names over their three columns.
  const lists = book.priceLists;
  rows.push([
    blank(HEADER),
    blank(HEADER),
    blank(HEADER),
    blank(HEADER),
    ...lists.flatMap((name) => [str(name, HEADER), blank(HEADER), blank(HEADER)]),
  ]);
  rows.push([
    str("Rasa", HEADER),
    str("Ukuran", HEADER),
    str("Isi bersih (g)", HEADER_RIGHT),
    str("HPP / pcs", HEADER_RIGHT),
    ...lists.flatMap(() => [str("Harga", HEADER_RIGHT), str("Untung (Rp)", HEADER_RIGHT), str("Untung (%)", HEADER_RIGHT)]),
  ]);
  if (book.priceRows.length === 0) {
    rows.push([str("Belum ada resep atau ukuran. Isi dulu di web.", NOTE)]);
    return rows;
  }
  let previous = "";
  for (const p of book.priceRows) {
    const r = rows.length + 1;
    const firstOfFlavor = p.flavor !== previous;
    previous = p.flavor;
    const lead: Format = firstOfFlavor && r > 6 ? border("top") : {};
    const cells: Cell[] = [
      str(p.flavor, mix(lead, firstOfFlavor ? BOLD : {})),
      str(p.size, lead),
      p.netGrams === null ? blank(lead) : num(p.netGrams, mix(DECIMAL, lead)),
      p.hpp === null ? str("belum lengkap", mix(NOTE, lead)) : num(Math.round(p.hpp), mix(ACC, BOLD, lead)),
    ];
    p.prices.forEach((price, i) => {
      const priceCol = colName(4 + i * 3); // E, H, K, ...
      if (price === null) {
        cells.push(str("-", mix(NOTE, lead)), blank(lead), blank(lead));
        return;
      }
      cells.push(num(price, mix(ACC, lead)));
      if (p.hpp === null || p.hpp <= 0) {
        cells.push(blank(lead), blank(lead));
        return;
      }
      const markup = (price - p.hpp) / p.hpp;
      cells.push(
        formula(`=${priceCol}${r}-D${r}`, mix(ACC, lead, markup < 0 ? text(DEBT_FG) : {})),
        formula(`=(${priceCol}${r}-D${r})/D${r}`, mix(PCT, lead, markupFormat(markup)))
      );
    });
    rows.push(cells);
  }
  rows.push(
    [],
    [str("Warna untung: merah = rugi, coklat = di bawah 25%, hijau = 25% ke atas.", NOTE)],
    [str("\"-\" = golongan ini belum punya harga untuk ukuran tersebut (mengikuti harga Eceran).", NOTE)]
  );
  return rows;
}

// Price-list columns past Z are not expected (a handful of groups at most).
export const priceWidths = (book: HppBook) => [150, 130, 100, 110, ...book.priceLists.flatMap(() => [110, 110, 90])];

// ---- Resep & Kemasan ---------------------------------------------------------------

const ITEM_HEADER = (first: string) => [
  str(first, HEADER),
  str("Jumlah", HEADER_RIGHT),
  str("Satuan", HEADER),
  str("Harga bahan", HEADER_RIGHT),
  str("per", HEADER),
  str("Biaya", HEADER_RIGHT),
];

function itemRows(rows: Cell[][], items: CostedItem[]): { first: number; last: number } {
  const first = rows.length + 1;
  for (const it of items) {
    rows.push([
      str(it.material),
      num(it.qty, DECIMAL),
      str(it.unit),
      it.price === null ? str("belum ada harga", text(DEBT_FG, { italic: true })) : num(Math.round(it.price * 100) / 100, ACC),
      str(it.priceUnit),
      it.cost === null ? blank() : num(Math.round(it.cost), ACC),
    ]);
  }
  return { first, last: rows.length };
}

export function recipeRows(book: HppBook): Cell[][] {
  const rows: Cell[][] = [
    [str("Resep & Kemasan", TITLE)],
    [str(`${updated(book)} · biaya memakai harga beli terakhir tiap bahan`, NOTE)],
    [],
  ];
  if (book.recipes.length === 0) rows.push([str("Belum ada resep. Isi dulu di menu Resep & HPP di web.", NOTE)], []);
  for (const r of book.recipes) {
    rows.push([str(r.flavor, SUBTITLE), blank(), blank(), str(`hasil ${r.yieldKg.toLocaleString("id-ID")} kg per adonan`, NOTE)]);
    rows.push(ITEM_HEADER("Bahan"));
    const { first, last } = itemRows(rows, r.items);
    rows.push([str("Biaya lain per adonan (tenaga, gas, dll.)"), blank(), blank(), blank(), blank(), num(r.otherCost, ACC)]);
    const total = rows.length + 1;
    rows.push([str("Total biaya per adonan", SUBTOTAL), ...Array.from({ length: 4 }, () => blank(SUBTOTAL)), formula(`=SUM(F${first}:F${last + 1})`, mix(ACC, SUBTOTAL))]);
    const missing = r.items.some((i) => i.cost === null);
    rows.push([
      str("Biaya adonan per kg", GRAND_TOTAL),
      ...Array.from({ length: 4 }, () => blank(GRAND_TOTAL)),
      missing || r.yieldKg <= 0 ? str("belum lengkap", mix(NOTE, GRAND_TOTAL)) : formula(`=F${total}/${r.yieldKg}`, mix(ACC, GRAND_TOTAL)),
    ]);
    rows.push([]);
  }

  if (book.packaging.length) rows.push([str("Kemasan per pcs", TITLE)], []);
  for (const p of book.packaging) {
    rows.push([str(p.size, SUBTITLE)]);
    rows.push(ITEM_HEADER("Bahan kemasan"));
    const { first, last } = itemRows(rows, p.items);
    rows.push([
      str("Total kemasan per pcs", SUBTOTAL),
      ...Array.from({ length: 4 }, () => blank(SUBTOTAL)),
      p.items.some((i) => i.cost === null) ? str("belum lengkap", mix(NOTE, SUBTOTAL)) : formula(`=SUM(F${first}:F${last})`, mix(ACC, SUBTOTAL)),
    ]);
    rows.push([]);
  }
  rows.push([str("HPP per pcs = isi bersih (kg) × biaya adonan per kg + total kemasan per pcs.", NOTE)]);
  return rows;
}

// ---- Pembelian Bahan ---------------------------------------------------------------

export const PURCHASE_COLUMNS: Column[] = [
  { title: "Tanggal", width: 100 },
  { title: "Bulan", width: 100 },
  { title: "Bahan", width: 190 },
  { title: "Jenis", width: 90 },
  { title: "Merek", width: 130 },
  { title: "Pemasok", width: 150 },
  { title: "Jumlah", width: 90 },
  { title: "Satuan", width: 80 },
  { title: "Total Harga", width: 130 },
  { title: "Harga per Satuan", width: 140 },
];

export function purchaseRows(book: HppBook): Cell[][] {
  const rows: Cell[][] = [headerRow(PURCHASE_COLUMNS)];
  for (const p of book.purchases) {
    const r = rows.length + 1;
    rows.push([
      dateCell(p.date),
      str(MONTH_NAMES[Number(p.date.slice(5, 7)) - 1]),
      str(p.material),
      str(p.kind),
      str(p.brand),
      str(p.supplier),
      num(p.qty, DECIMAL),
      str(p.unit),
      num(p.total, RP),
      p.qty > 0 ? formula(`=I${r}/G${r}`, RP) : blank(),
    ]);
  }
  return rows;
}

// ---- tabs ------------------------------------------------------------------------

export function hppTabs(book: HppBook): Map<string, TabContent> {
  return new Map<string, TabContent>([
    [HPP_TAB.monthly, { rows: monthlyRows(book), widths: GRID_WIDTHS, frozenRows: 0, frozenColumns: 1, filter: false }],
    [HPP_TAB.prices, { rows: priceRows(book), widths: priceWidths(book), frozenRows: 5, frozenColumns: 2, filter: false }],
    [HPP_TAB.recipes, { rows: recipeRows(book), widths: [260, 90, 80, 120, 70, 120], frozenRows: 0, filter: false }],
    [HPP_TAB.materials, { rows: materialRows(book), widths: GRID_WIDTHS, frozenRows: 0, frozenColumns: 1, filter: false }],
    [HPP_TAB.purchases, { rows: purchaseRows(book), widths: PURCHASE_COLUMNS.map((c) => c.width), frozenRows: 1, filter: true }],
  ]);
}

export const hppEnsureTabs = (existing: ExistingTab[]) => ensureTabs(existing, HPP_TABS);
