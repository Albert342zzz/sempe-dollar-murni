// Shared building blocks for the Google Sheets books the web writes
// (Penjualan, Keuangan, HPP): cell helpers, one house style, and the requests
// that rewrite a tab. Pure functions, no I/O.

export type Rgb = { red: number; green: number; blue: number };
export const hex = (h: string): Rgb => ({
  red: parseInt(h.slice(1, 3), 16) / 255,
  green: parseInt(h.slice(3, 5), 16) / 255,
  blue: parseInt(h.slice(5, 7), 16) / 255,
});

export const BROWN = hex("#4a3428");
export const MUTED = hex("#8a7a6d");
export const WHITE = hex("#ffffff");
export const ALT = hex("#faf5ee");
export const TOTAL_BG = hex("#f1e6d8");
export const SECTION_BG = hex("#f7efe4");
export const LINE = hex("#e5d8c7");
export const DEBT_FG = hex("#b4234a");
export const PAID_FG = hex("#4d6b2f");
export const WARN_FG = hex("#8c5a3c");

export type Format = Record<string, unknown>;
export type Cell = { userEnteredValue?: Record<string, string | number>; userEnteredFormat?: Format };

export const RP: Format = { numberFormat: { type: "NUMBER", pattern: '"Rp"#,##0' } };
export const QTY: Format = { numberFormat: { type: "NUMBER", pattern: "#,##0" } };
export const DECIMAL: Format = { numberFormat: { type: "NUMBER", pattern: "#,##0.###" } };
export const DATE: Format = { numberFormat: { type: "DATE", pattern: "dd/mm/yyyy" } };
export const PCT: Format = { numberFormat: { type: "PERCENT", pattern: "0.0%" } };
// Financial statements: amounts "dalam Rupiah" (the unit is in the title),
// negatives in brackets, zero as a dash.
export const ACC: Format = { numberFormat: { type: "NUMBER", pattern: '#,##0;(#,##0);"-"' } };

export const text = (fg: Rgb, extra: Format = {}): Format => ({ textFormat: { foregroundColorStyle: { rgbColor: fg }, ...extra } });
export const fill = (bg: Rgb): Format => ({ backgroundColorStyle: { rgbColor: bg } });
const side = (style: "SOLID" | "DOUBLE", color: Rgb = LINE) => ({ style, colorStyle: { rgbColor: color } });
export const border = (where: "top" | "bottom"): Format => ({ borders: { [where]: side("SOLID") } });

export const TITLE: Format = text(BROWN, { bold: true, fontSize: 14 });
export const SUBTITLE: Format = text(BROWN, { bold: true });
export const NOTE: Format = text(MUTED, { italic: true });
export const HEADER: Format = {
  ...fill(BROWN),
  ...text(WHITE, { bold: true }),
  verticalAlignment: "MIDDLE",
  wrapStrategy: "WRAP",
};
export const HEADER_RIGHT: Format = { ...HEADER, horizontalAlignment: "RIGHT" };
export const TOTAL: Format = { ...fill(TOTAL_BG), ...border("top"), textFormat: { bold: true } };
// A section heading row inside a statement ("Beban usaha").
export const SECTION: Format = { ...fill(SECTION_BG), textFormat: { bold: true } };
// Subtotal: a single rule above. Grand total: single above, double below.
export const SUBTOTAL: Format = { borders: { top: side("SOLID", MUTED) }, textFormat: { bold: true } };
export const GRAND_TOTAL: Format = {
  ...fill(TOTAL_BG),
  borders: { top: side("SOLID", BROWN), bottom: side("DOUBLE", BROWN) },
  textFormat: { bold: true },
};
// A value carried over from an earlier month (no purchase that month).
export const CARRIED: Format = text(MUTED, { italic: true });

export const str = (value: string, format: Format = {}): Cell => ({ userEnteredValue: { stringValue: value }, userEnteredFormat: format });
export const num = (value: number, format: Format = {}): Cell => ({ userEnteredValue: { numberValue: value }, userEnteredFormat: format });
export const formula = (value: string, format: Format = {}): Cell => ({ userEnteredValue: { formulaValue: value }, userEnteredFormat: format });
export const blank = (format: Format = {}): Cell => ({ userEnteredFormat: format });
export const dateCell = (iso: string | null, format: Format = {}) => (iso ? num(dateSerial(iso), { ...DATE, ...format }) : blank(format));
// Merge formats; nested textFormat and borders are combined, not replaced.
export function mix(...formats: Format[]): Format {
  const out: Format = {};
  for (const f of formats) {
    for (const [k, v] of Object.entries(f)) {
      out[k] = (k === "textFormat" || k === "borders") && out[k] ? { ...(out[k] as object), ...(v as object) } : v;
    }
  }
  return out;
}

// Days since 1899-12-30: the date serial Sheets and Excel use.
export function dateSerial(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number);
  return (Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86_400_000;
}

// Column letter for a 0-based index (A..Z, AA..).
export function colName(i: number): string {
  let s = "";
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

export type Column = { title: string; width: number };
export const headerRow = (cols: Column[]) => cols.map((c) => str(c.title, HEADER));
export const reportTop = (title: string, note: string): Cell[][] => [[str(title, TITLE)], [str(note, NOTE)], []];

// ---- requests --------------------------------------------------------------

export const PROTECTION_NOTE = "Diisi otomatis dari web Sempe Dollar Murni";

export type TabContent = { rows: Cell[][]; widths: number[]; frozenRows: number; frozenColumns?: number; filter: boolean };

// Wipe a tab and write rows into it, with frozen rows/columns, column widths
// and (for data tabs) a filter on the header row.
export function writeTabRequests(sheetId: number, tab: TabContent): object[] {
  const columns = Math.max(tab.widths.length, ...tab.rows.map((r) => r.length));
  return [
    { updateCells: { range: { sheetId }, fields: "userEnteredValue,userEnteredFormat" } },
    {
      updateSheetProperties: {
        properties: {
          sheetId,
          gridProperties: {
            frozenRowCount: tab.frozenRows,
            frozenColumnCount: tab.frozenColumns ?? 0,
            rowCount: Math.max(1000, tab.rows.length + 50),
          },
        },
        fields: "gridProperties.frozenRowCount,gridProperties.frozenColumnCount,gridProperties.rowCount",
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

export type TabSpec = { title: string; sheetId: number };
export type ExistingTab = { sheetId: number; title: string; protections?: string[] };

// Requests that bring a file's tabs in line with a book:
//   • a brand-new file's single blank tab becomes the first tab
//   • missing tabs are added, in order
//   • `remove` tabs are deleted
//   • every book tab warns before someone edits it by hand
// Tabs the owner added themselves are left alone.
export function ensureTabs(
  existing: ExistingTab[],
  tabs: readonly TabSpec[],
  remove: ExistingTab[] = []
): { requests: object[]; ids: Map<string, number> } {
  const ids = new Map(existing.map((s) => [s.title, s.sheetId]));
  const used = new Set(existing.map((s) => s.sheetId));
  const requests: object[] = [];
  const ours = new Set(tabs.map((t) => t.title));
  const first = tabs[0].title;

  if (!ids.has(first) && existing.length === 1 && !ours.has(existing[0].title)) {
    const only = existing[0];
    requests.push({ updateSheetProperties: { properties: { sheetId: only.sheetId, title: first, index: 0 }, fields: "title,index" } });
    ids.delete(only.title);
    ids.set(first, only.sheetId);
  }

  tabs.forEach((tab, index) => {
    if (ids.has(tab.title)) return;
    let sheetId = tab.sheetId;
    while (used.has(sheetId)) sheetId += 100;
    used.add(sheetId);
    requests.push({ addSheet: { properties: { sheetId, title: tab.title, index } } });
    ids.set(tab.title, sheetId);
  });

  for (const s of remove) {
    requests.push({ deleteSheet: { sheetId: s.sheetId } });
    ids.delete(s.title);
  }

  const alreadyProtected = new Set(existing.filter((s) => s.protections?.includes(PROTECTION_NOTE)).map((s) => s.sheetId));
  for (const tab of tabs) {
    const sheetId = ids.get(tab.title)!;
    if (alreadyProtected.has(sheetId)) continue;
    requests.push({ addProtectedRange: { protectedRange: { range: { sheetId }, description: PROTECTION_NOTE, warningOnly: true } } });
  }

  return { requests, ids };
}
