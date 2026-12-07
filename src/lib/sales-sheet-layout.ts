// Layout of the yearly Google Sheets file the web generates:
//   • "Ringkasan"  – per-month and per-flavor totals, as live formulas over the
//                    month tabs (so edits made in Sheets show up right away)
//   • "Januari" … "Desember" – one tab per month, one row per flavor + size,
//                    grouped per receipt ("nota") like the owner's old sheet
//
// Pure functions that build Sheets API requests. The month tab is also what
// "Ambil dari Google Sheets" reads back through parseSalesRows (long layout).

import { MONTH_NAMES } from "@/lib/months";

export type SheetLine = { flavor: string; size: string; qty: number; unitPrice: number };
export type SheetReceipt = { date: string | null; customer: string; lines: SheetLine[] };

export const SUMMARY_TAB = "Ringkasan";
export const monthTab = (month: number) => MONTH_NAMES[month - 1];

// Sheet ids the app assigns when it creates the tabs (stable, so the summary
// formulas and later pushes keep pointing at the same tabs).
export const SUMMARY_SHEET_ID = 1000;
export const monthSheetId = (month: number) => 1000 + month;

const HEADER_ROW = 4; // 1-based; data starts on the next row
const FIRST_ROW = HEADER_ROW + 1;

export const MONTH_COLUMNS = [
  { title: "No.", width: 48 },
  { title: "Tanggal", width: 104 },
  { title: "Nama Toko", width: 210 },
  { title: "Rasa", width: 130 },
  { title: "Ukuran", width: 140 },
  { title: "Jumlah", width: 80 },
  { title: "Harga Satuan", width: 120 },
  { title: "Subtotal", width: 130 },
  { title: "Total Nota", width: 140 },
] as const;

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

type Format = Record<string, unknown>;
type Cell = { userEnteredValue?: Record<string, string | number>; userEnteredFormat?: Format };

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

const str = (value: string, format: Format = {}): Cell => ({ userEnteredValue: { stringValue: value }, userEnteredFormat: format });
const num = (value: number, format: Format = {}): Cell => ({ userEnteredValue: { numberValue: value }, userEnteredFormat: format });
const formula = (value: string, format: Format = {}): Cell => ({ userEnteredValue: { formulaValue: value }, userEnteredFormat: format });
const blank = (format: Format = {}): Cell => ({ userEnteredFormat: format });

// Days since 1899-12-30: the date serial Sheets and Excel use.
export function dateSerial(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number);
  return (Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86_400_000;
}

const quote = (tab: string) => `'${tab.replace(/'/g, "''")}'`;

// ---- month tab -------------------------------------------------------------

export function monthRows(year: number, month: number, receipts: SheetReceipt[], stamp: string): Cell[][] {
  const rows: Cell[][] = [
    [str(`Penjualan ${monthTab(month)} ${year}`, TITLE)],
    [str(`Dibuat otomatis dari web Sempe Dollar Murni · diperbarui ${stamp}`, NOTE)],
    [],
    MONTH_COLUMNS.map((c) => str(c.title, HEADER)),
  ];

  const filled = receipts.filter((r) => r.lines.length > 0);
  if (filled.length === 0) {
    rows.push([str("Belum ada penjualan di bulan ini.", NOTE)]);
    return rows;
  }

  filled.forEach((receipt, i) => {
    const bg = i % 2 === 1 ? fill(ALT) : {};
    const first = rows.length + 1; // 1-based row of the receipt's first line
    const last = first + receipt.lines.length - 1;
    receipt.lines.forEach((line, j) => {
      const r = rows.length + 1;
      const edge = j === receipt.lines.length - 1 ? border("bottom") : {};
      const f = (extra: Format = {}) => ({ ...bg, ...edge, verticalAlignment: "TOP", ...extra });
      const head = j === 0;
      rows.push([
        head ? num(i + 1, f({ horizontalAlignment: "CENTER" })) : blank(f()),
        head && receipt.date ? num(dateSerial(receipt.date), f(DATE)) : blank(f()),
        head ? str(receipt.customer, f()) : blank(f()),
        str(line.flavor, f()),
        str(line.size, f()),
        num(line.qty, f(QTY)),
        num(line.unitPrice, f(RP)),
        formula(`=F${r}*G${r}`, f(RP)),
        head ? formula(`=SUM(H${first}:H${last})`, f({ ...RP, textFormat: { bold: true } })) : blank(f()),
      ]);
    });
  });

  const end = rows.length;
  const total = { ...fill(TOTAL_BG), ...border("top"), textFormat: { bold: true } };
  rows.push([
    str("TOTAL", total),
    blank(total),
    blank(total),
    blank(total),
    blank(total),
    formula(`=SUM(F${FIRST_ROW}:F${end})`, { ...total, ...QTY }),
    blank(total),
    formula(`=SUM(H${FIRST_ROW}:H${end})`, { ...total, ...RP }),
    blank(total),
  ]);
  return rows;
}

// ---- summary tab -----------------------------------------------------------

export function summaryRows(year: number, flavors: string[]): Cell[][] {
  const months = MONTH_NAMES.map((_, i) => quote(monthTab(i + 1)));
  const col = (tab: string, c: string) => `${tab}!${c}${FIRST_ROW}:${c}`;

  const rows: Cell[][] = [
    [str(`Ringkasan Penjualan ${year}`, TITLE)],
    [str("Angka di tab ini dihitung otomatis dari tab tiap bulan.", NOTE)],
    [],
    [
      str("Bulan", HEADER),
      str("Nota", HEADER),
      str("Terjual (pcs)", HEADER),
      str("Total Penjualan", HEADER),
      blank(),
      str("Rasa", HEADER),
      str("Terjual (pcs)", HEADER),
      str("Total Penjualan", HEADER),
    ],
  ];

  // Every formula takes ONE argument: Sheets parses API formulas in the file's
  // locale, and an Indonesian file separates arguments with ";" instead of ",".
  // A line row is one with a flavor in column D (skips the TOTAL row).
  const height = Math.max(12, flavors.length);
  for (let i = 0; i < height; i++) {
    const r = rows.length + 1;
    const row: Cell[] = [];
    if (i < 12) {
      const t = months[i];
      row.push(
        str(MONTH_NAMES[i]),
        formula(`=COUNT(${col(t, "A")})`, QTY),
        formula(`=SUMPRODUCT((${col(t, "D")}<>"")*${col(t, "F")})`, QTY),
        formula(`=SUMPRODUCT((${col(t, "D")}<>"")*${col(t, "F")}*${col(t, "G")})`, RP)
      );
    } else {
      row.push(blank(), blank(), blank(), blank());
    }
    row.push(blank());
    if (i < flavors.length) {
      row.push(
        str(flavors[i]),
        formula("=" + months.map((t) => `SUMPRODUCT((${col(t, "D")}=F${r})*${col(t, "F")})`).join("+"), QTY),
        formula("=" + months.map((t) => `SUMPRODUCT((${col(t, "D")}=F${r})*${col(t, "F")}*${col(t, "G")})`).join("+"), RP)
      );
    }
    rows.push(row);
  }

  // Year total sits right under the 12 months.
  const total = { ...fill(TOTAL_BG), ...border("top"), textFormat: { bold: true } };
  const monthTotalRow = FIRST_ROW + 12;
  const sum = (c: string) => `=SUM(${c}${FIRST_ROW}:${c}${FIRST_ROW + 11})`;
  const totalCells = [
    str("TOTAL", total),
    formula(sum("B"), { ...total, ...QTY }),
    formula(sum("C"), { ...total, ...QTY }),
    formula(sum("D"), { ...total, ...RP }),
  ];
  const idx = monthTotalRow - 1;
  rows[idx] = [...totalCells, ...(rows[idx]?.slice(4) ?? [])];
  return rows;
}

// ---- requests --------------------------------------------------------------

const widths = (sheetId: number, list: readonly number[]) =>
  list.map((pixelSize, i) => ({
    updateDimensionProperties: {
      range: { sheetId, dimension: "COLUMNS", startIndex: i, endIndex: i + 1 },
      properties: { pixelSize },
      fields: "pixelSize",
    },
  }));

// Wipe a tab and write rows into it, with frozen header and column widths.
export function writeTabRequests(sheetId: number, rows: Cell[][], columnWidths: readonly number[]): object[] {
  return [
    { updateCells: { range: { sheetId }, fields: "userEnteredValue,userEnteredFormat" } },
    {
      updateSheetProperties: {
        properties: {
          sheetId,
          gridProperties: { frozenRowCount: HEADER_ROW, rowCount: Math.max(1000, rows.length + 50) },
        },
        fields: "gridProperties.frozenRowCount,gridProperties.rowCount",
      },
    },
    {
      updateCells: {
        start: { sheetId, rowIndex: 0, columnIndex: 0 },
        rows: rows.map((values) => ({ values })),
        fields: "userEnteredValue,userEnteredFormat",
      },
    },
    ...widths(sheetId, columnWidths),
  ];
}

export const MONTH_WIDTHS = MONTH_COLUMNS.map((c) => c.width);
export const SUMMARY_WIDTHS = [120, 70, 110, 150, 24, 140, 110, 150];

// Tabs the file should have, in order.
export const YEAR_TABS = [
  { title: SUMMARY_TAB, sheetId: SUMMARY_SHEET_ID },
  ...MONTH_NAMES.map((_, i) => ({ title: monthTab(i + 1), sheetId: monthSheetId(i + 1) })),
];

// Requests that create the missing tabs (and rename the blank default tab of a
// new file to "Ringkasan"). Returns the sheet id each title ends up with.
export function ensureTabsRequests(existing: { sheetId: number; title: string }[]): {
  requests: object[];
  ids: Map<string, number>;
  created: Set<string>;
} {
  const ids = new Map(existing.map((s) => [s.title, s.sheetId]));
  const used = new Set(existing.map((s) => s.sheetId));
  const created = new Set<string>();
  const requests: object[] = [];
  const ours = new Set(YEAR_TABS.map((t) => t.title));

  // A brand-new file has a single empty tab ("Sheet1"/"Lembar1"): reuse it.
  if (!ids.has(SUMMARY_TAB) && existing.length === 1 && !ours.has(existing[0].title)) {
    const only = existing[0];
    requests.push({
      updateSheetProperties: { properties: { sheetId: only.sheetId, title: SUMMARY_TAB, index: 0 }, fields: "title,index" },
    });
    ids.delete(only.title);
    ids.set(SUMMARY_TAB, only.sheetId);
    created.add(SUMMARY_TAB);
  }

  YEAR_TABS.forEach((tab, index) => {
    if (ids.has(tab.title)) return;
    let sheetId = tab.sheetId;
    while (used.has(sheetId)) sheetId += 100;
    used.add(sheetId);
    requests.push({ addSheet: { properties: { sheetId, title: tab.title, index } } });
    ids.set(tab.title, sheetId);
    created.add(tab.title);
  });

  return { requests, ids, created };
}
