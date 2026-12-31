import * as XLSX from "xlsx";
import { lookupSize, lookupFlavor } from "@/lib/sales-codes";

// =============================================================================
// SALES EXCEL PARSER (deterministic — does NOT use AI for calculations)
// =============================================================================
// File format (wide/matrix layout):
//   • "Rasa" column         → flavor code (w, p, kj, ...)
//   • "Harga Satuan" column → unit price
//   • "Quantity" header spans MANY columns, each column = one size
//     (Kaleng, Dus, 1/2, KP, DK, DS, TB, TK). Cell value =
//     number of units sold for that size on that row.
//   • "Jumlah"/"Total" columns are ignored (we recalculate from price × qty
//     to avoid double-counting; "Total" is only a per-receipt total).
//   • "Tanggal" column (optional) → day of the sale. A blank date cell means
//     "same day as the row above" (dates are often written once per receipt).
//
// Each data row = one flavor + one size (whichever size column is filled).
// =============================================================================

const FLAVOR_RE = /\b(rasa|flavou?r)\b/i;
const PRICE_RE = /(harga|satuan|hrg|price)/i;
const DATE_RE = /\b(tanggal|tgl|date)\b/i;
const NO_RE = /^\s*no\.?\s*$/i;
const CUSTOMER_RE = /(nama\s*toko|toko|pelanggan|pembeli|konsumen|customer)/i;
const NOTE_RE = /^\s*(keterangan|catatan|ket\.?|notes?)\s*$/i;
const DEBT_RE = /(piutang|hutang|utang|belum\s*(di)?bayar|kurang\s*bayar)/i;

export type ParsedRecord = {
  flavor: string;
  size: string;
  qty: number;
  unitPrice: number;
  amount: number;
  receipt?: number; // index into ParseResult.receipts; absent when the file has no receipts
};

// One "nota" (No. / Tanggal / Nama Toko block in the owner's sheet).
export type ParsedReceipt = {
  date: string | null; // YYYY-MM-DD
  customer: string;
  note?: string; // "Keterangan", when the file has that column
  debt?: number; // "Piutang" (unpaid amount), when the file has that column
  code?: string; // "ID Nota", in the web's own yearly book
};

// The month a file belongs to; lets a bare day number ("5") become a full date.
export type Period = { year: number; month: number };

export type Breakdown = {
  label: string;
  qty: number;
  amount: number;
};

// Per-product totals. Flavor and size are kept as separate fields (they are
// separate columns in SalesRecord too) so the UI can show them in their own
// columns instead of one merged "Keju 350gr" string.
export type ProductBreakdown = {
  flavor: string;
  size: string;
  qty: number;
  amount: number;
};

// Display label when the two need to be shown as one string (e.g. AI prompts).
export function productLabel(p: { flavor: string; size: string }): string {
  return p.flavor ? `${p.flavor} ${p.size}` : p.size;
}

export type SalesAggregates = {
  totalAmount: number;
  totalQty: number;
  validRows: number;
  skippedRows: number;
  byProduct: ProductBreakdown[]; // flavor + size kept separate
  byFlavor: Breakdown[]; // "Keju"
  bySize: Breakdown[]; // "350gr"
};

export type ParseResult = {
  records: ParsedRecord[];
  receipts: ParsedReceipt[]; // empty when the file has no No./Tanggal/Nama Toko columns
  aggregates: SalesAggregates;
  skippedRowNumbers: number[]; // Excel row numbers that were skipped
};

// Parse a cell value to number; handles Indonesian number format ("15.000", "Rp 15.000").
function toNumber(value: unknown): number {
  if (typeof value === "number") return value;
  if (value == null) return 0;
  const digits = String(value).replace(/[^\d]/g, "");
  return digits ? parseInt(digits, 10) : 0;
}

// Convert a cell to text. Excel often coerces the "1/2" header into a date
// (e.g. Feb 1); turn it back into "d/m" (or "m/d") so it matches a size code.
function cellText(value: unknown): string {
  if (value instanceof Date && !isNaN(value.getTime())) {
    const dm = `${value.getDate()}/${value.getMonth() + 1}`;
    const md = `${value.getMonth() + 1}/${value.getDate()}`;
    if (lookupSize(dm)) return dm;
    if (lookupSize(md)) return md;
    return dm;
  }
  return String(value ?? "").trim();
}

const MONTH_PREFIX: [RegExp, number][] = [
  [/^jan/, 1], [/^feb|^peb/, 2], [/^mar/, 3], [/^apr/, 4], [/^mei|^may/, 5], [/^jun/, 6],
  [/^jul/, 7], [/^agu|^agt|^aug/, 8], [/^sep/, 9], [/^okt|^oct/, 10], [/^nov|^nop/, 11], [/^des|^dec/, 12],
];

function isoDate(y: number, m: number, d: number): string | null {
  if (y < 100) y += 2000;
  const date = new Date(Date.UTC(y, m - 1, d));
  const ok = date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
  return ok ? `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}` : null;
}

// Read a "Tanggal" cell. Accepts real Excel dates, Excel serial numbers,
// "5/12/2026", "05-12-26", "2026-12-05", "5 Des 2026", or a bare day ("5")
// when the period is known. Day comes before month (Indonesian order).
export function parseSaleDate(value: unknown, period?: Period): string | null {
  if (value instanceof Date && !isNaN(value.getTime())) {
    return isoDate(value.getFullYear(), value.getMonth() + 1, value.getDate());
  }
  if (typeof value === "number") {
    if (Number.isInteger(value) && value >= 1 && value <= 31) {
      return period ? isoDate(period.year, period.month, value) : null;
    }
    const d = XLSX.SSF.parse_date_code(value);
    return d ? isoDate(d.y, d.m, d.d) : null;
  }
  const text = String(value ?? "").trim().toLowerCase();
  if (!text) return null;

  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(text);
  if (m) return isoDate(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/.exec(text);
  if (m) return isoDate(+m[3], +m[2], +m[1]);
  m = /^(\d{1,2})\s+([a-z]+)\.?\s*(\d{2,4})?$/.exec(text);
  if (m) {
    const month = MONTH_PREFIX.find(([re]) => re.test(m![2]))?.[1];
    const year = m[3] ? +m[3] : period?.year;
    return month && year ? isoDate(year, month, +m[1]) : null;
  }
  if (/^\d{1,2}$/.test(text) && period) return isoDate(period.year, period.month, +text);
  return null;
}

type Layout = {
  sizeHeaderRow: number; // last header row; data starts below it
  flavorCol: number;
  priceCol: number;
  dateCol: number; // -1 when the file has no date column
  noCol: number; // "No." (receipt number), -1 if absent
  customerCol: number; // "Nama Toko", -1 if absent
  noteCol: number; // "Keterangan", -1 if absent
  debtCol: number; // "Piutang", -1 if absent
  sizeCols: { col: number; label: string }[]; // wide layout: one column per size
  long?: { sizeCol: number; qtyCol: number }; // long layout: "Ukuran" + "Jumlah" columns
};

const SIZE_COL_RE = /^\s*(ukuran|size|kemasan)\s*$/i;
const QTY_COL_RE = /^\s*(jumlah|qty|quantity|pcs|banyak)(\s*\(pcs\))?\s*$/i;

// Long layout (the sheet the web generates): one row per flavor + size, with
// "Rasa", "Ukuran" and "Jumlah" columns in a single header row.
function detectLongLayout(rows: unknown[][]): Layout | null {
  const scan = Math.min(rows.length, 20);
  for (let r = 0; r < scan; r++) {
    const texts = (rows[r] ?? []).map((c) => String(c ?? ""));
    const find = (re: RegExp) => texts.findIndex((t) => re.test(t));
    const flavorCol = find(FLAVOR_RE);
    const sizeCol = find(SIZE_COL_RE);
    const qtyCol = find(QTY_COL_RE);
    if (flavorCol === -1 || sizeCol === -1 || qtyCol === -1) continue;
    return {
      sizeHeaderRow: r,
      flavorCol,
      priceCol: find(PRICE_RE),
      dateCol: find(DATE_RE),
      noCol: find(NO_RE),
      customerCol: find(CUSTOMER_RE),
      noteCol: find(NOTE_RE),
      debtCol: find(DEBT_RE),
      sizeCols: [],
      long: { sizeCol, qtyCol },
    };
  }
  return null;
}

// Detect layout: size header row = row with the most cells matching a known size code.
// Flavor and price columns are searched in that row and the row above it.
function detectLayout(rows: unknown[][]): Layout | null {
  const long = detectLongLayout(rows);
  if (long) return long;

  const scan = Math.min(rows.length, 20);

  let sizeHeaderRow = -1;
  let bestCount = 0;
  for (let r = 0; r < scan; r++) {
    const row = rows[r] ?? [];
    let count = 0;
    for (const cell of row) if (lookupSize(cellText(cell))) count++;
    if (count > bestCount) {
      bestCount = count;
      sizeHeaderRow = r;
    }
  }
  if (sizeHeaderRow === -1 || bestCount < 2) return null;

  const sizeCols: { col: number; label: string }[] = [];
  (rows[sizeHeaderRow] ?? []).forEach((cell, c) => {
    const text = cellText(cell);
    if (text !== "") {
      sizeCols.push({ col: c, label: lookupSize(text)?.label ?? text });
    }
  });

  let flavorCol = -1;
  let priceCol = -1;
  let dateCol = -1;
  let noCol = -1;
  let customerCol = -1;
  let noteCol = -1;
  let debtCol = -1;
  for (const r of [sizeHeaderRow - 1, sizeHeaderRow]) {
    if (r < 0) continue;
    (rows[r] ?? []).forEach((cell, c) => {
      const t = String(cell ?? "");
      if (flavorCol === -1 && FLAVOR_RE.test(t)) flavorCol = c;
      if (priceCol === -1 && PRICE_RE.test(t)) priceCol = c;
      if (dateCol === -1 && DATE_RE.test(t)) dateCol = c;
      if (noCol === -1 && NO_RE.test(t)) noCol = c;
      if (customerCol === -1 && CUSTOMER_RE.test(t)) customerCol = c;
      if (noteCol === -1 && NOTE_RE.test(t)) noteCol = c;
      if (debtCol === -1 && DEBT_RE.test(t)) debtCol = c;
    });
  }

  if (flavorCol === -1 || sizeCols.length === 0) return null;
  return { sizeHeaderRow, flavorCol, priceCol, dateCol, noCol, customerCol, noteCol, debtCol, sizeCols };
}

const MONTH_TAB = [
  ["jan", "januari"], ["feb", "februari"], ["mar", "maret"], ["apr", "april"],
  ["mei", "may"], ["jun", "juni"], ["jul", "juli"], ["agu", "agt", "ags", "agustus", "aug"],
  ["sep", "september"], ["okt", "oktober", "oct"], ["nov", "november"], ["des", "desember", "dec"],
];

// Which tab holds the month: "des26", "Des 2026", "Desember 2026", ...
// A single-tab file is used as is. Several tabs and no match → error, so a
// wrong month is never imported silently.
export function pickSheet(names: string[], period?: Period): string {
  if (names.length === 1 || !period) return names[0];
  const yy = String(period.year).slice(2);
  const wanted = new Set(
    // A bare month name ("Januari") is the yearly file the web generates.
    MONTH_TAB[period.month - 1].flatMap((m) => [m, `${m}${yy}`, `${m}${period.year}`])
  );
  const match = names.find((n) => wanted.has(n.toLowerCase().replace(/[^a-z0-9]/g, "")));
  if (match) return match;
  throw new Error(
    `Tab untuk bulan ini tidak ditemukan (contoh nama: "${MONTH_TAB[period.month - 1][0]}${yy}"). Tab yang ada: ${names.join(", ")}.`
  );
}

export function parseSalesWorkbook(buffer: ArrayBuffer, period?: Period): ParseResult {
  const wb = XLSX.read(buffer, { type: "array", cellDates: true });
  const sheet = wb.Sheets[pickSheet(wb.SheetNames, period)];
  // blankrows:true keeps array index aligned with the Excel row number (index + 1).
  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    raw: true,
    blankrows: true,
  });
  return parseSalesRows(rows, period);
}

// Parse a grid of cells (row 0 = spreadsheet row 1). Shared by the Excel upload
// and the Google Sheets import, which hands over the same kind of grid.
export function parseSalesRows(rows: unknown[][], period?: Period): ParseResult {
  const layout = detectLayout(rows);
  if (!layout) {
    throw new Error(
      "Tidak bisa mengenali tata letak. Pastikan ada kolom 'Rasa' dan header ukuran (Kaleng, Dus, 1/2, KP, DK, DS, TB, TK), atau kolom 'Rasa', 'Ukuran' dan 'Jumlah'."
    );
  }

  const { sizeHeaderRow, flavorCol, priceCol, dateCol, noCol, customerCol, noteCol, debtCol, sizeCols, long } = layout;

  // The (size, qty) pairs a row holds: one per filled size column (wide), or
  // the row's "Ukuran" + "Jumlah" cells (long).
  const quantities = (row: unknown[]): { label: string; qty: number }[] => {
    if (long) {
      const text = cellText(row[long.sizeCol]);
      return [{ label: lookupSize(text)?.label ?? text, qty: toNumber(row[long.qtyCol]) }];
    }
    return sizeCols.map(({ col, label }) => ({ label, qty: toNumber(row[col]) }));
  };
  const records: ParsedRecord[] = [];
  const receipts: ParsedReceipt[] = [];
  const skippedRowNumbers: number[] = [];
  const tracksReceipts = noCol !== -1 || dateCol !== -1 || customerCol !== -1;
  const filled = (cell: unknown) => cell != null && String(cell).trim() !== "";

  let lastDate: string | null = null;
  // Info of the receipt being read; it is only stored once it gets a sales line.
  let pending: ParsedReceipt | null = null;
  let current = -1;

  for (let r = sizeHeaderRow + 1; r < rows.length; r++) {
    const row = rows[r] ?? [];
    if (row.every((c) => c == null || String(c).trim() === "")) continue;

    // A "TOTAL" row only sums the rows above it.
    if (row.some((c) => typeof c === "string" && /^\s*total\s*$/i.test(c))) continue;

    const excelRow = r + 1; // array index = Excel row number - 1

    // Blank date = same day as the previous row (one date per receipt).
    if (dateCol !== -1 && filled(row[dateCol])) lastDate = parseSaleDate(row[dateCol], period);

    // A new receipt starts at a filled "No." cell; without a No. column, at a
    // filled date or customer cell.
    if (tracksReceipts) {
      const starts =
        noCol !== -1
          ? filled(row[noCol])
          : (dateCol !== -1 && filled(row[dateCol])) || (customerCol !== -1 && filled(row[customerCol]));
      if (starts || (current === -1 && !pending)) {
        pending = {
          date: lastDate,
          customer: customerCol !== -1 ? cellText(row[customerCol]) : "",
          ...(noteCol !== -1 && { note: "" }),
          ...(debtCol !== -1 && { debt: 0 }),
        };
      }

      // Keterangan / Piutang may sit on any row of the receipt (the old sheet
      // puts them next to the receipt total, on its last row).
      const target = pending ?? receipts[current];
      if (target) {
        if (noteCol !== -1 && !target.note && filled(row[noteCol])) target.note = cellText(row[noteCol]).slice(0, 200);
        if (debtCol !== -1) target.debt = (target.debt ?? 0) + toNumber(row[debtCol]);
      }
    }

    // A sales row MUST have a flavor. Rows without one (e.g. TOTAL/summary rows
    // that only sum the size columns) are skipped — per-size totals are already
    // computed separately in bySize.
    const flavorText = cellText(row[flavorCol]);
    if (flavorText === "") {
      const hasQty = quantities(row).some(({ qty }) => qty > 0);
      if (hasQty) skippedRowNumbers.push(excelRow);
      continue;
    }

    const flavor = lookupFlavor(flavorText)?.label ?? flavorText;
    const unitPrice = priceCol !== -1 ? toNumber(row[priceCol]) : 0;

    let emitted = 0;
    for (const { label, qty } of quantities(row)) {
      if (qty > 0 && label !== "") {
        if (pending) {
          receipts.push(pending);
          current = receipts.length - 1;
          pending = null;
        }
        records.push({
          flavor,
          size: label,
          qty,
          unitPrice,
          amount: qty * unitPrice,
          ...(tracksReceipts && { receipt: current }),
        });
        emitted++;
      }
    }

    // Flavor present but no size qty — incomplete row.
    if (emitted === 0) skippedRowNumbers.push(excelRow);
  }

  // Another kind of sheet that happens to have a flavor column (a bookkeeping
  // tab, say) gives a few stray rows and a meaningless total. Refuse it.
  if (skippedRowNumbers.length >= 20 && skippedRowNumbers.length > records.length * 2) {
    throw new Error(
      `Sepertinya ini bukan laporan penjualan: hanya ${records.length} baris terbaca dan ${skippedRowNumbers.length} baris tidak dikenali. Cek lagi berkas atau tab yang dipilih.`
    );
  }

  return {
    records,
    receipts,
    skippedRowNumbers,
    aggregates: aggregate(records, skippedRowNumbers.length),
  };
}

function addTo(map: Map<string, Breakdown>, label: string, qty: number, amount: number) {
  const b = map.get(label) ?? { label, qty: 0, amount: 0 };
  b.qty += qty;
  b.amount += amount;
  map.set(label, b);
}

function addToProduct(
  map: Map<string, ProductBreakdown>,
  flavor: string,
  size: string,
  qty: number,
  amount: number
) {
  const key = `${flavor} ${size}`;
  const b = map.get(key) ?? { flavor, size, qty: 0, amount: 0 };
  b.qty += qty;
  b.amount += amount;
  map.set(key, b);
}

const sortByAmount = (a: { amount: number }, b: { amount: number }) =>
  b.amount - a.amount;

// Exported separately so it can be reused (e.g. regenerate insight from stored records).
export function aggregate(
  records: ParsedRecord[],
  skippedRows: number
): SalesAggregates {
  let totalAmount = 0;
  let totalQty = 0;

  const productMap = new Map<string, ProductBreakdown>();
  const flavorMap = new Map<string, Breakdown>();
  const sizeMap = new Map<string, Breakdown>();

  for (const rec of records) {
    totalAmount += rec.amount;
    totalQty += rec.qty;

    addToProduct(productMap, rec.flavor, rec.size, rec.qty, rec.amount);
    if (rec.flavor) addTo(flavorMap, rec.flavor, rec.qty, rec.amount);
    addTo(sizeMap, rec.size, rec.qty, rec.amount);
  }

  return {
    totalAmount,
    totalQty,
    validRows: records.length,
    skippedRows,
    byProduct: [...productMap.values()].sort(sortByAmount),
    byFlavor: [...flavorMap.values()].sort(sortByAmount),
    bySize: [...sizeMap.values()].sort(sortByAmount),
  };
}
