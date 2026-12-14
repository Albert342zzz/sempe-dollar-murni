// A "Rekap Tahunan" table (history.ts YearView) written as a Sheets block:
// one row per item, Januari..Desember side by side, a total column and,
// when the view has one, a total row as live SUM formulas. Pure functions.

import { MONTH_NAMES } from "@/lib/months";
import type { YearView } from "@/lib/history";
import {
  ACC,
  blank,
  CARRIED,
  colName,
  DECIMAL,
  formula,
  GRAND_TOTAL,
  HEADER,
  HEADER_RIGHT,
  mix,
  NOTE,
  num,
  str,
  SUBTITLE,
  type Cell,
  type Format,
} from "@/lib/sheet-format";

// Column A = label, B..M = months, N = total.
export const LABEL_COL = 0;
export const TOTAL_COL = 13;
export const GRID_WIDTHS = [230, ...Array<number>(12).fill(96), 112];
export const monthCol = (month: number) => colName(month); // 1 -> B

export const gridHeader = (first: string, total: string | null): Cell[] => [
  str(first, HEADER),
  ...MONTH_NAMES.map((m) => str(m, HEADER_RIGHT)),
  total === null ? blank(HEADER) : str(total, HEADER_RIGHT),
];

const totalLabel = (view: YearView) => (view.total === "sum" ? "Total" : view.total === "last" ? "Terakhir" : null);
const valueFormat = (view: YearView): Format => (view.format === "rp" ? ACC : DECIMAL);
const lastValue = (values: (number | null)[]) => [...values].reverse().find((v) => v !== null) ?? null;

// Appends the block to `rows` (formulas need to know where it lands).
export function gridBlock(rows: Cell[][], view: YearView, title: string, note = view.note ?? ""): void {
  rows.push([str(title, SUBTITLE)]);
  if (note) rows.push([str(note, NOTE)]);
  rows.push(gridHeader(view.format === "rp" ? "Uraian (Rp)" : "Uraian", totalLabel(view)));
  if (view.rows.length === 0) {
    rows.push([str(view.empty ?? "Belum ada data.", NOTE)], []);
    return;
  }
  const fmt = valueFormat(view);
  const first = rows.length + 1; // 1-based row of the first item
  for (const r of view.rows) {
    const at = rows.length + 1;
    const cells: Cell[] = [str(r.sub ? `${r.label} (${r.sub})` : r.label)];
    r.values.forEach((v, i) => cells.push(v === null ? blank() : num(v, r.carried?.[i] ? mix(fmt, CARRIED) : fmt)));
    if (view.total === "sum") cells.push(formula(`=SUM(B${at}:M${at})`, mix(fmt, { textFormat: { bold: true } })));
    else if (view.total === "last") {
      const v = lastValue(r.values);
      cells.push(v === null ? blank() : num(v, mix(fmt, { textFormat: { bold: true } })));
    }
    rows.push(cells);
  }
  const last = rows.length;
  if (view.footer) {
    const used = (i: number) => view.rows.some((r) => r.values[i] !== null);
    const cells: Cell[] = [str(view.footer, GRAND_TOTAL)];
    for (let i = 0; i < 12; i++) {
      const c = monthCol(i + 1);
      cells.push(used(i) ? formula(`=SUM(${c}${first}:${c}${last})`, mix(fmt, GRAND_TOTAL)) : blank(GRAND_TOTAL));
    }
    cells.push(view.total === "none" ? blank(GRAND_TOTAL) : formula(`=SUM(N${first}:N${last})`, mix(fmt, GRAND_TOTAL)));
    rows.push(cells);
  }
  rows.push([]);
}
