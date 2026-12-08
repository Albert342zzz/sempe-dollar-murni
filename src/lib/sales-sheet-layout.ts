// Layout of the yearly Google Sheets book ("Penjualan 2027") the web generates.
//
// Data tabs: header on row 1, one complete row per item, no blank "same as
// above" cells and no total rows, so filters, pivots and imports just work:
//   • "Nota"       – one row per receipt (ID Nota is the key)
//   • "Rincian"    – one row per flavor + size sold
//   • "Pembayaran" – one row per payment towards a receipt's piutang
// Report tabs, rebuilt on every push:
//   • "Ringkasan"  – per month and per flavor, as live formulas over the data tabs
//   • "Piutang"    – what is still owed today, with its age
//   • "Toko"       – totals per shop
//
// Pure functions that build Sheets API requests. "Rincian" + "Nota" are also
// what the import reads back (sales-book-reader.ts).

import { MONTH_NAMES } from "@/lib/months";
import { agingLabel, AGING_BUCKETS, daysBetween, debtStatus } from "@/lib/sales-ledger";

export type BookLine = { flavor: string; size: string; qty: number; unitPrice: number };
export type BookReceipt = {
  code: string; // "ID Nota"
  date: string | null;
  month: number;
  customer: string;
  note: string;
  debt: number; // piutang awal
  paid: number; // payments towards it so far
  paidOffOn: string | null;
  lines: BookLine[];
};
export type BookPayment = { date: string; code: string; customer: string; amount: number; method: string; note: string };
export type BookDebt = {
  code: string;
  date: string | null;
  customer: string;
  source: "Nota" | "Saldo awal";
  debt: number;
  paid: number;
  note: string;
};
export type BookCustomer = { name: string; receipts: number; qty: number; amount: number; remaining: number; lastDate: string | null };
export type YearBook = {
  year: number;
  receipts: BookReceipt[];
  looseLines: (BookLine & { month: number })[]; // old uploads without receipts
  payments: BookPayment[]; // dated in this year
  debts: BookDebt[]; // still owed today (this year and before)
  customers: BookCustomer[];
  openingTotal: number; // "saldo awal piutang" carried into this year
  flavors: string[];
  today: string;
  stamp: string;
};

// ---- tabs and columns ------------------------------------------------------

export const TAB = {
  summary: "Ringkasan",
  receipts: "Nota",
  lines: "Rincian",
  payments: "Pembayaran",
  debts: "Piutang",
  customers: "Toko",
} as const;

// Sheet ids the app gives its tabs (a range the old monthly layout never used).
export const BOOK_TABS = [
  { title: TAB.summary, sheetId: 2000 },
  { title: TAB.receipts, sheetId: 2001 },
  { title: TAB.lines, sheetId: 2002 },
  { title: TAB.payments, sheetId: 2003 },
  { title: TAB.debts, sheetId: 2004 },
  { title: TAB.customers, sheetId: 2005 },
] as const;

type Column = { title: string; width: number };

export const RECEIPT_COLUMNS: Column[] = [
  { title: "ID Nota", width: 110 },
  { title: "Tanggal", width: 100 },
  { title: "Bulan", width: 100 },
  { title: "Nama Toko", width: 200 },
  { title: "Item (pcs)", width: 90 },
  { title: "Total", width: 130 },
  { title: "Piutang Awal", width: 130 },
  { title: "Dibayar Saat Nota", width: 140 },
  { title: "Cicilan", width: 120 },
  { title: "Sisa Piutang", width: 130 },
  { title: "Status", width: 110 },
  { title: "Tanggal Lunas", width: 110 },
  { title: "Keterangan", width: 240 },
];

export const LINE_COLUMNS: Column[] = [
  { title: "ID Nota", width: 110 },
  { title: "Tanggal", width: 100 },
  { title: "Bulan", width: 100 },
  { title: "Nama Toko", width: 200 },
  { title: "Rasa", width: 130 },
  { title: "Ukuran", width: 150 },
  { title: "Jumlah", width: 80 },
  { title: "Harga Satuan", width: 120 },
  { title: "Subtotal", width: 130 },
];

export const PAYMENT_COLUMNS: Column[] = [
  { title: "Tanggal", width: 100 },
  { title: "Bulan", width: 100 },
  { title: "ID Nota", width: 110 },
  { title: "Nama Toko", width: 200 },
  { title: "Nominal", width: 130 },
  { title: "Metode", width: 110 },
  { title: "Keterangan", width: 240 },
];

const DEBT_COLUMNS: Column[] = [
  { title: "ID Nota", width: 110 },
  { title: "Tanggal Nota", width: 110 },
  { title: "Nama Toko", width: 200 },
  { title: "Sumber", width: 100 },
  { title: "Piutang Awal", width: 130 },
  { title: "Sudah Dibayar", width: 130 },
  { title: "Sisa", width: 130 },
  { title: "Umur (hari)", width: 90 },
  { title: "Kelompok Umur", width: 120 },
  { title: "Keterangan", width: 240 },
];

const CUSTOMER_COLUMNS: Column[] = [
  { title: "Nama Toko", width: 220 },
  { title: "Nota", width: 70 },
  { title: "Terjual (pcs)", width: 110 },
  { title: "Total Penjualan", width: 150 },
  { title: "Sisa Piutang", width: 140 },
  { title: "Nota Terakhir", width: 120 },
];

const SUMMARY_WIDTHS = [150, 70, 110, 150, 130, 140, 24, 140, 110, 150];

const letter = (i: number) => String.fromCharCode(65 + i);
const colLetter = (cols: Column[], title: string) => letter(cols.findIndex((c) => c.title === title));

// ---- styling ---------------------------------------------------------------

type Rgb = { red: number; green: number; blue: number };
const hex = (h: string): Rgb => ({
  red: parseInt(h.slice(1, 3), 16) / 255,
  green: parseInt(h.slice(3, 5), 16) / 255,
  blue: parseInt(h.slice(5, 7), 16) / 255,
});

const BROWN = hex("#4a3428");
const MUTED = hex("#8a7a6d");
const WHITE = hex("#ffffff");
const ALT = hex("#faf5ee");
const TOTAL_BG = hex("#f1e6d8");
const LINE = hex("#e5d8c7");
const DEBT_FG = hex("#b4234a");
const PAID_FG = hex("#4d6b2f");

type Format = Record<string, unknown>;
export type Cell = { userEnteredValue?: Record<string, string | number>; userEnteredFormat?: Format };

const RP = { numberFormat: { type: "NUMBER", pattern: '"Rp"#,##0' } };
const QTY = { numberFormat: { type: "NUMBER", pattern: "#,##0" } };
const DATE = { numberFormat: { type: "DATE", pattern: "dd/mm/yyyy" } };

const text = (fg: Rgb, extra: Format = {}) => ({ textFormat: { foregroundColorStyle: { rgbColor: fg }, ...extra } });
const fill = (bg: Rgb) => ({ backgroundColorStyle: { rgbColor: bg } });
const border = (side: "top" | "bottom") => ({
  borders: { [side]: { style: "SOLID", colorStyle: { rgbColor: LINE } } },
});

const TITLE: Format = text(BROWN, { bold: true, fontSize: 14 });
const NOTE: Format = text(MUTED, { italic: true });
const HEADER: Format = {
  ...fill(BROWN),
  ...text(WHITE, { bold: true }),
  verticalAlignment: "MIDDLE",
  wrapStrategy: "WRAP",
};
const TOTAL: Format = { ...fill(TOTAL_BG), ...border("top"), textFormat: { bold: true } };

const str = (value: string, format: Format = {}): Cell => ({ userEnteredValue: { stringValue: value }, userEnteredFormat: format });
const num = (value: number, format: Format = {}): Cell => ({ userEnteredValue: { numberValue: value }, userEnteredFormat: format });
const formula = (value: string, format: Format = {}): Cell => ({ userEnteredValue: { formulaValue: value }, userEnteredFormat: format });
const blank = (format: Format = {}): Cell => ({ userEnteredFormat: format });
const dateCell = (iso: string | null, format: Format = {}) => (iso ? num(dateSerial(iso), { ...DATE, ...format }) : blank(format));

// Days since 1899-12-30: the date serial Sheets and Excel use.
export function dateSerial(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number);
  return (Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86_400_000;
}

const monthName = (m: number) => MONTH_NAMES[m - 1];
const header = (cols: Column[]) => cols.map((c) => str(c.title, HEADER));
const reportTop = (title: string, note: string): Cell[][] => [[str(title, TITLE)], [str(note, NOTE)], []];
const statusFormat = (status: string) => (status === "Lunas" ? text(PAID_FG) : text(DEBT_FG, { bold: true }));
const owedFormat = (amount: number) => (amount > 0 ? { ...RP, ...text(DEBT_FG, { bold: true }) } : RP);

// ---- data tabs -------------------------------------------------------------

export function receiptRows(book: YearBook): Cell[][] {
  const rows: Cell[][] = [header(RECEIPT_COLUMNS)];
  for (const r of book.receipts) {
    const total = r.lines.reduce((s, l) => s + l.qty * l.unitPrice, 0);
    const remaining = Math.max(0, r.debt - r.paid);
    const status = debtStatus(r.debt, r.paid);
    rows.push([
      str(r.code),
      dateCell(r.date),
      str(monthName(r.month)),
      str(r.customer),
      num(r.lines.reduce((s, l) => s + l.qty, 0), QTY),
      num(total, RP),
      num(r.debt, RP),
      num(total - r.debt, RP),
      num(r.paid, RP),
      num(remaining, owedFormat(remaining)),
      str(status, statusFormat(status)),
      dateCell(r.paidOffOn),
      str(r.note, { wrapStrategy: "WRAP" }),
    ]);
  }
  return rows;
}

export function lineRows(book: YearBook): Cell[][] {
  const rows: Cell[][] = [header(LINE_COLUMNS)];
  book.receipts.forEach((r, i) => {
    // Shade every other receipt so its lines read as one block.
    const f = (extra: Format = {}) => ({ ...(i % 2 === 1 ? fill(ALT) : {}), ...extra });
    for (const l of r.lines) {
      rows.push([
        str(r.code, f()),
        dateCell(r.date, f()),
        str(monthName(r.month), f()),
        str(r.customer, f()),
        str(l.flavor, f()),
        str(l.size, f()),
        num(l.qty, f(QTY)),
        num(l.unitPrice, f(RP)),
        num(l.qty * l.unitPrice, f(RP)),
      ]);
    }
  });
  for (const l of book.looseLines) {
    rows.push([
      str(""),
      blank(),
      str(monthName(l.month)),
      str("Tanpa nota"),
      str(l.flavor),
      str(l.size),
      num(l.qty, QTY),
      num(l.unitPrice, RP),
      num(l.qty * l.unitPrice, RP),
    ]);
  }
  return rows;
}

export function paymentRows(book: YearBook): Cell[][] {
  const rows: Cell[][] = [header(PAYMENT_COLUMNS)];
  for (const p of book.payments) {
    rows.push([
      dateCell(p.date),
      str(monthName(Number(p.date.slice(5, 7)))),
      str(p.code),
      str(p.customer),
      num(p.amount, RP),
      str(p.method),
      str(p.note, { wrapStrategy: "WRAP" }),
    ]);
  }
  return rows;
}

// ---- report tabs -----------------------------------------------------------

const dayFormat = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const formatDay = (iso: string) => dayFormat.format(new Date(`${iso}T00:00:00Z`));
const NO_DATE = "Tanpa tanggal";

export function debtRows(book: YearBook): Cell[][] {
  const rows = reportTop(
    `Piutang per ${formatDay(book.today)}`,
    "Nota dan saldo awal yang belum lunas, dari yang paling lama. Umur dihitung dari tanggal nota."
  );
  rows.push(header(DEBT_COLUMNS));
  const items = book.debts
    .map((d) => ({ ...d, remaining: Math.max(0, d.debt - d.paid), age: d.date ? daysBetween(d.date, book.today) : null }))
    .filter((d) => d.remaining > 0)
    .sort((a, b) => (b.age ?? Infinity) - (a.age ?? Infinity));

  if (items.length === 0) {
    rows.push([str("Tidak ada piutang. Semua nota sudah lunas.", NOTE)]);
    return rows;
  }
  const group = (age: number | null) => (age === null ? NO_DATE : agingLabel(age));
  for (const d of items) {
    rows.push([
      str(d.code),
      dateCell(d.date),
      str(d.customer),
      str(d.source),
      num(d.debt, RP),
      num(d.paid, RP),
      num(d.remaining, owedFormat(d.remaining)),
      d.age === null ? blank() : num(d.age, QTY),
      str(group(d.age)),
      str(d.note, { wrapStrategy: "WRAP" }),
    ]);
  }
  const sum = (k: "debt" | "paid" | "remaining") => items.reduce((s, d) => s + d[k], 0);
  rows.push([
    str("TOTAL", TOTAL),
    blank(TOTAL),
    str(`${items.length} piutang`, TOTAL),
    blank(TOTAL),
    num(sum("debt"), { ...TOTAL, ...RP }),
    num(sum("paid"), { ...TOTAL, ...RP }),
    num(sum("remaining"), { ...TOTAL, ...RP }),
    blank(TOTAL),
    blank(TOTAL),
    blank(TOTAL),
  ]);

  // Age summary under the list.
  rows.push([], [str("Kelompok Umur", HEADER), str("Jumlah", HEADER), str("Sisa", HEADER)]);
  for (const g of [...AGING_BUCKETS.map((b) => b.label), NO_DATE]) {
    const inGroup = items.filter((d) => group(d.age) === g);
    if (g === NO_DATE && inGroup.length === 0) continue;
    rows.push([str(g), num(inGroup.length, QTY), num(inGroup.reduce((s, d) => s + d.remaining, 0), RP)]);
  }
  return rows;
}

export function customerRows(book: YearBook): Cell[][] {
  const rows = reportTop(`Penjualan per Toko ${book.year}`, "Diurutkan dari total penjualan terbesar. Sisa piutang per hari ini.");
  rows.push(header(CUSTOMER_COLUMNS));
  if (book.customers.length === 0) {
    rows.push([str("Belum ada penjualan tahun ini.", NOTE)]);
    return rows;
  }
  for (const c of book.customers) {
    rows.push([
      str(c.name),
      num(c.receipts, QTY),
      num(c.qty, QTY),
      num(c.amount, RP),
      num(c.remaining, owedFormat(c.remaining)),
      dateCell(c.lastDate),
    ]);
  }
  const sum = (k: "receipts" | "qty" | "amount" | "remaining") => book.customers.reduce((s, c) => s + c[k], 0);
  rows.push([
    str(`TOTAL (${book.customers.length} toko)`, TOTAL),
    num(sum("receipts"), { ...TOTAL, ...QTY }),
    num(sum("qty"), { ...TOTAL, ...QTY }),
    num(sum("amount"), { ...TOTAL, ...RP }),
    num(sum("remaining"), { ...TOTAL, ...RP }),
    blank(TOTAL),
  ]);
  return rows;
}

export const SUMMARY_FIRST_ROW = 5; // 1-based row of January

export function summaryRows(book: YearBook): Cell[][] {
  const quote = (tab: string) => `'${tab.replace(/'/g, "''")}'`;
  const range = (tab: string, cols: Column[], title: string) => {
    const c = colLetter(cols, title);
    return `${quote(tab)}!${c}2:${c}`;
  };
  const N = (t: string) => range(TAB.receipts, RECEIPT_COLUMNS, t);
  const R = (t: string) => range(TAB.lines, LINE_COLUMNS, t);
  const P = (t: string) => range(TAB.payments, PAYMENT_COLUMNS, t);

  const rows: Cell[][] = reportTop(
    `Ringkasan Penjualan ${book.year}`,
    `Dihitung otomatis dari tab Nota, Rincian dan Pembayaran · diperbarui ${book.stamp}`
  );
  rows.push([
    str("Bulan", HEADER),
    str("Nota", HEADER),
    str("Terjual (pcs)", HEADER),
    str("Total Penjualan", HEADER),
    str("Piutang Baru", HEADER),
    str("Kas Masuk", HEADER),
    blank(),
    str("Rasa", HEADER),
    str("Terjual (pcs)", HEADER),
    str("Total Penjualan", HEADER),
  ]);

  // Every formula takes ONE argument: Sheets parses API formulas in the file's
  // locale, and an Indonesian file separates arguments with ";" instead of ",".
  const first = SUMMARY_FIRST_ROW;
  const sum = (c: string) => `=SUM(${c}${first}:${c}${first + 11})`;
  const remaining = book.debts.reduce((s, d) => s + Math.max(0, d.debt - d.paid), 0);
  const height = Math.max(16, book.flavors.length);
  for (let i = 0; i < height; i++) {
    const r = first + i;
    let left: Cell[];
    if (i < 12) {
      const m = `A${r}`;
      left = [
        str(MONTH_NAMES[i]),
        formula(`=SUMPRODUCT((${N("Bulan")}=${m})*1)`, QTY),
        formula(`=SUMPRODUCT((${R("Bulan")}=${m})*${R("Jumlah")})`, QTY),
        formula(`=SUMPRODUCT((${R("Bulan")}=${m})*${R("Subtotal")})`, RP),
        formula(`=SUMPRODUCT((${N("Bulan")}=${m})*${N("Piutang Awal")})`, RP),
        // Cash in: paid at the sale + payments received that month.
        formula(
          `=SUMPRODUCT((${N("Bulan")}=${m})*${N("Dibayar Saat Nota")})+SUMPRODUCT((${P("Bulan")}=${m})*${P("Nominal")})`,
          RP
        ),
      ];
    } else if (i === 12) {
      left = [
        str("TOTAL", TOTAL),
        formula(sum("B"), { ...TOTAL, ...QTY }),
        formula(sum("C"), { ...TOTAL, ...QTY }),
        formula(sum("D"), { ...TOTAL, ...RP }),
        formula(sum("E"), { ...TOTAL, ...RP }),
        formula(sum("F"), { ...TOTAL, ...RP }),
      ];
    } else if (i === 14) {
      left = [str("Saldo awal piutang"), blank(), blank(), num(book.openingTotal, RP), blank(), blank()];
    } else if (i === 15) {
      left = [str("Sisa piutang saat ini"), blank(), blank(), num(remaining, owedFormat(remaining)), blank(), blank()];
    } else {
      left = [blank(), blank(), blank(), blank(), blank(), blank()];
    }
    const row = [...left, blank()];
    if (i < book.flavors.length) {
      row.push(
        str(book.flavors[i]),
        formula(`=SUMPRODUCT((${R("Rasa")}=H${r})*${R("Jumlah")})`, QTY),
        formula(`=SUMPRODUCT((${R("Rasa")}=H${r})*${R("Subtotal")})`, RP)
      );
    }
    rows.push(row);
  }
  return rows;
}

// ---- requests --------------------------------------------------------------

export const PROTECTION_NOTE = "Diisi otomatis dari web Sempe Dollar Murni";

export type TabContent = { rows: Cell[][]; widths: number[]; frozenRows: number; filter: boolean };

export function bookTabs(book: YearBook): Map<string, TabContent> {
  const widths = (cols: Column[]) => cols.map((c) => c.width);
  return new Map<string, TabContent>([
    [TAB.summary, { rows: summaryRows(book), widths: SUMMARY_WIDTHS, frozenRows: 4, filter: false }],
    [TAB.receipts, { rows: receiptRows(book), widths: widths(RECEIPT_COLUMNS), frozenRows: 1, filter: true }],
    [TAB.lines, { rows: lineRows(book), widths: widths(LINE_COLUMNS), frozenRows: 1, filter: true }],
    [TAB.payments, { rows: paymentRows(book), widths: widths(PAYMENT_COLUMNS), frozenRows: 1, filter: true }],
    [TAB.debts, { rows: debtRows(book), widths: widths(DEBT_COLUMNS), frozenRows: 4, filter: false }],
    [TAB.customers, { rows: customerRows(book), widths: widths(CUSTOMER_COLUMNS), frozenRows: 4, filter: false }],
  ]);
}

// Wipe a tab and write rows into it, with frozen rows, column widths and (for
// data tabs) a filter on the header row.
export function writeTabRequests(sheetId: number, tab: TabContent): object[] {
  const columns = Math.max(tab.widths.length, ...tab.rows.map((r) => r.length));
  return [
    { updateCells: { range: { sheetId }, fields: "userEnteredValue,userEnteredFormat" } },
    {
      updateSheetProperties: {
        properties: {
          sheetId,
          gridProperties: { frozenRowCount: tab.frozenRows, rowCount: Math.max(1000, tab.rows.length + 50) },
        },
        fields: "gridProperties.frozenRowCount,gridProperties.rowCount",
      },
    },
    {
      updateCells: {
        start: { sheetId, rowIndex: 0, columnIndex: 0 },
        rows: tab.rows.map((values) => ({ values })),
        fields: "userEnteredValue,userEnteredFormat",
      },
    },
    ...tab.widths.map((pixelSize, i) => ({
      updateDimensionProperties: {
        range: { sheetId, dimension: "COLUMNS", startIndex: i, endIndex: i + 1 },
        properties: { pixelSize },
        fields: "pixelSize",
      },
    })),
    tab.filter
      ? {
          setBasicFilter: {
            filter: { range: { sheetId, startRowIndex: 0, endRowIndex: tab.rows.length, startColumnIndex: 0, endColumnIndex: columns } },
          },
        }
      : { clearBasicFilter: { sheetId } },
  ];
}

// Requests that bring the file's tabs in line with the book:
//   • a brand-new file's single blank tab becomes "Ringkasan"
//   • missing tabs are added, in order
//   • month tabs of the old monthly layout (made by the web) are removed
//   • every book tab warns before someone edits it by hand
export function ensureTabsRequests(existing: { sheetId: number; title: string; protections?: string[] }[]): {
  requests: object[];
  ids: Map<string, number>;
} {
  const ids = new Map(existing.map((s) => [s.title, s.sheetId]));
  const used = new Set(existing.map((s) => s.sheetId));
  const requests: object[] = [];
  const ours = new Set<string>(BOOK_TABS.map((t) => t.title));
  const months = new Set<string>(MONTH_NAMES);
  // Old monthly layout: tabs "Januari".."Desember" with ids 1001-1999.
  const legacy = existing.filter((s) => months.has(s.title) && s.sheetId > 1000 && s.sheetId < 2000);

  if (!ids.has(TAB.summary) && existing.length === 1 && !ours.has(existing[0].title)) {
    const only = existing[0];
    requests.push({
      updateSheetProperties: { properties: { sheetId: only.sheetId, title: TAB.summary, index: 0 }, fields: "title,index" },
    });
    ids.delete(only.title);
    ids.set(TAB.summary, only.sheetId);
  }

  BOOK_TABS.forEach((tab, index) => {
    if (ids.has(tab.title)) return;
    let sheetId: number = tab.sheetId;
    while (used.has(sheetId)) sheetId += 100;
    used.add(sheetId);
    requests.push({ addSheet: { properties: { sheetId, title: tab.title, index } } });
    ids.set(tab.title, sheetId);
  });

  for (const s of legacy) {
    requests.push({ deleteSheet: { sheetId: s.sheetId } });
    ids.delete(s.title);
  }

  const alreadyProtected = new Set(existing.filter((s) => s.protections?.includes(PROTECTION_NOTE)).map((s) => s.sheetId));
  for (const tab of BOOK_TABS) {
    const sheetId = ids.get(tab.title)!;
    if (alreadyProtected.has(sheetId)) continue;
    requests.push({ addProtectedRange: { protectedRange: { range: { sheetId }, description: PROTECTION_NOTE, warningOnly: true } } });
  }

  return { requests, ids };
}
