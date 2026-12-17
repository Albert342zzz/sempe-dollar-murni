// Reading the monthly history blocks of an old bookkeeping workbook. Pure:
// works on a SheetJS worksheet, no files and no database.
//
// A block is a table with one row per month: a label column ("mar'15") and
// number columns. Blocks move between sheets (a column or row added above
// them), so a block is found by its header text, and its columns are given
// as offsets from the label column. The header texts and offsets come from a
// mapping file kept outside the code (see scripts/import-archive.mts), so no
// workbook content lives in the repository.

import * as XLSX from "xlsx";
import { parseMonthLabel, type ParsedLabel } from "@/lib/archive/labels";
import { ymKey } from "@/lib/archive/types";

export type BlockSpec = {
  anchor: string; // header text above the label column (matched trimmed, any case)
  minRow?: number; // 0-based: search from this row …
  minCol?: number; // … and these columns
  maxCol?: number;
  dataOffset: number; // first data row = anchor row + this
  // Number columns: name -> offset from the label column (several offsets are added up).
  fields?: Record<string, number | number[]>;
  // Columns whose header text names a size; values are per-size quantities.
  sizes?: { from: number; to: number; headerOffset: number };
  // A column that should equal the sum of some fields (a check, not imported).
  check?: { offset: number; sumOf: string[] };
};

export type BlockRow = {
  row: number; // 0-based sheet row
  label: string;
  parsed: ParsedLabel;
  year: number;
  month: number;
  fields: Record<string, number>;
  sizes: Record<string, number>;
  checkValue: number | null;
};

export type BlockIssue = { row: number; label: string; problem: string };

export type BlockResult = {
  anchor: string | null; // cell address of the header, null when not found
  rows: BlockRow[]; // one per month, in month order
  issues: BlockIssue[];
};

const cellAt = (ws: XLSX.WorkSheet, r: number, c: number) => ws[XLSX.utils.encode_cell({ r, c })] as XLSX.CellObject | undefined;
const textOf = (cell: XLSX.CellObject | undefined) => (cell ? String(cell.w ?? cell.v ?? "").replace(/\s+/g, " ").trim() : "");

// A number from a cell: numbers as they are; text like "Rp 1.250.000" or
// "1,250,000.00" read as rupiah; "-" and blanks are no value.
export function numberOf(cell: XLSX.CellObject | undefined): number | null {
  if (!cell) return null;
  if (typeof cell.v === "number") return Number.isFinite(cell.v) ? cell.v : null;
  const s = String(cell.v ?? "").trim();
  if (!s || /^[-–—]+$/.test(s)) return null;
  const digits = s.replace(/^rp\.?/i, "").replace(/[.,](?=\d{3}(\D|$))/g, "").replace(",", ".");
  const n = Number(digits);
  return Number.isFinite(n) ? n : null;
}

function findAnchor(ws: XLSX.WorkSheet, spec: BlockSpec): { r: number; c: number } | null {
  const range = XLSX.utils.decode_range(ws["!ref"] ?? "A1:A1");
  const want = spec.anchor.trim().toLowerCase();
  const c0 = spec.minCol ?? range.s.c;
  const c1 = Math.min(spec.maxCol ?? range.e.c, range.e.c);
  for (let r = spec.minRow ?? range.s.r; r <= range.e.r; r++) {
    for (let c = c0; c <= c1; c++) if (textOf(cellAt(ws, r, c)).toLowerCase() === want) return { r, c };
  }
  return null;
}

// Stop reading a block after this many rows without a month label.
const MAX_GAP = 12;
// A label more than this many months away from the rows around it is a misread.
const MAX_JUMP = 8;

export function readBlock(ws: XLSX.WorkSheet, spec: BlockSpec): BlockResult {
  const at = findAnchor(ws, spec);
  if (!at) return { anchor: null, rows: [], issues: [] };
  const range = XLSX.utils.decode_range(ws["!ref"] ?? "A1:A1");
  const issues: BlockIssue[] = [];

  const sizeNames: { offset: number; name: string }[] = [];
  if (spec.sizes) {
    for (let o = spec.sizes.from; o <= spec.sizes.to; o++) {
      const name = textOf(cellAt(ws, at.r + spec.sizes.headerOffset, at.c + o));
      if (name) sizeNames.push({ offset: o, name });
    }
  }

  // 1. Read rows until the block ends (the header again, or a long gap).
  const raw: { row: number; label: string; parsed: ParsedLabel; cells: (o: number) => number | null }[] = [];
  let gap = 0;
  for (let r = at.r + spec.dataOffset; r <= range.e.r && gap < MAX_GAP; r++) {
    const labelCell = cellAt(ws, r, at.c);
    const label = textOf(labelCell);
    if (label.toLowerCase() === spec.anchor.trim().toLowerCase()) break;
    const parsed = parseMonthLabel(labelCell);
    if (!parsed) {
      gap++;
      if (label) issues.push({ row: r, label, problem: "bukan label bulan" });
      continue;
    }
    gap = 0;
    raw.push({ row: r, label, parsed, cells: (o) => numberOf(cellAt(ws, r, at.c + o)) });
  }

  // 2. Fill in missing years from the rows before, then drop labels that jump
  //    far from both neighbours (a misread date or a typo in the year).
  // A date cell's two readings: take the one closer to the written labels
  // around it (see ParsedLabel.dateYear).
  const textYm = raw.map((x) => (x.parsed.how === "text" && x.parsed.year !== null ? x.parsed.year * 12 + x.parsed.month - 1 : null));
  const nearestText = (i: number) => {
    for (let d = 1; d < raw.length; d++) {
      const v = textYm[i - d] ?? textYm[i + d];
      if (v !== null && v !== undefined) return v;
    }
    return null;
  };
  for (const [i, x] of raw.entries()) {
    const alt = x.parsed.dateYear;
    const ref = nearestText(i);
    if (x.parsed.how !== "excel-date" || alt === undefined || ref === null || x.parsed.year === null) continue;
    const dist = (y: number) => Math.abs(y * 12 + x.parsed.month - 1 - ref);
    if (dist(alt) < dist(x.parsed.year)) x.parsed = { ...x.parsed, year: alt };
  }

  let lastYm: number | null = null;
  const dated = raw.map((x) => {
    let year = x.parsed.year;
    if (year === null && lastYm !== null) {
      const prevYear = Math.floor(lastYm / 12);
      const prevMonth = (lastYm % 12) + 1;
      year = x.parsed.month >= prevMonth ? prevYear : prevYear + 1;
    }
    const ym = year === null ? null : year * 12 + (x.parsed.month - 1);
    if (ym !== null) lastYm = ym;
    return { ...x, year, ym };
  });
  // How often each month appears, to tell an out-of-order row from a misread.
  const seen = new Map<number, number>();
  for (const x of dated) if (x.ym !== null) seen.set(x.ym, (seen.get(x.ym) ?? 0) + 1);

  const kept = dated.filter((x, i) => {
    if (x.ym === null) {
      issues.push({ row: x.row, label: x.label, problem: "tahun tidak diketahui" });
      return false;
    }
    const near = [dated[i - 1]?.ym, dated[i + 1]?.ym].filter((v): v is number => v !== null && v !== undefined);
    if (near.length && near.every((n) => Math.abs(n - x.ym!) > MAX_JUMP)) {
      // A label written out with its year, for a month no other row has, is
      // just a row pasted out of order: keep it. Otherwise it is a misread
      // date or a typo in the year: leave it out.
      if (x.parsed.how === "text" && seen.get(x.ym) === 1) {
        issues.push({ row: x.row, label: x.label, problem: "baris tidak urut, tetap dipakai" });
      } else {
        issues.push({ row: x.row, label: x.label, problem: "bulan/tahun meragukan (jauh dari baris sekitarnya), dilewati" });
        return false;
      }
    }
    if (x.parsed.how === "no-year") issues.push({ row: x.row, label: x.label, problem: `tahun ditebak: ${x.year}` });
    return true;
  });

  // 3. One row per month: when a month appears twice, a written label wins
  //    over one Excel turned into a date, then the later row wins.
  const byMonth = new Map<string, (typeof kept)[number]>();
  for (const x of kept) {
    const key = ymKey(x.year!, x.parsed.month);
    const prev = byMonth.get(key);
    if (prev) {
      const keepPrev = prev.parsed.how === "text" && x.parsed.how !== "text";
      const dropped = keepPrev ? x : prev;
      issues.push({ row: dropped.row, label: dropped.label, problem: `bulan ${key} dobel, baris ini dilewati` });
      if (keepPrev) continue;
    }
    byMonth.set(key, x);
  }

  const rows: BlockRow[] = [...byMonth.values()]
    .map((x) => {
      const fields: Record<string, number> = {};
      for (const [name, off] of Object.entries(spec.fields ?? {})) {
        const vals = (Array.isArray(off) ? off : [off]).map((o) => x.cells(o)).filter((v): v is number => v !== null);
        if (vals.length) fields[name] = Math.round(vals.reduce((s, v) => s + v, 0) * 1000) / 1000;
      }
      const sizes: Record<string, number> = {};
      for (const s of sizeNames) {
        const v = x.cells(s.offset);
        if (v) sizes[s.name] = (sizes[s.name] ?? 0) + v;
      }
      const checkValue = spec.check ? x.cells(spec.check.offset) : null;
      return { row: x.row, label: x.label, parsed: x.parsed, year: x.year!, month: x.parsed.month, fields, sizes, checkValue };
    })
    .sort((a, b) => a.year - b.year || a.month - b.month);

  // 4. The check column: the sum of the named fields should match it.
  if (spec.check) {
    for (const r of rows) {
      if (r.checkValue === null) continue;
      const sum = spec.check.sumOf.reduce((s, f) => s + (r.fields[f] ?? 0), 0);
      if (Math.abs(sum - r.checkValue) > 1) {
        issues.push({ row: r.row, label: r.label, problem: `jumlah biaya ${Math.round(sum)} ≠ kolom total ${Math.round(r.checkValue)}` });
      }
    }
  }

  return { anchor: XLSX.utils.encode_cell(at), rows, issues };
}

// Months in [first, last] that no row covers.
export function missingMonths(rows: { year: number; month: number }[]): string[] {
  if (!rows.length) return [];
  const have = new Set(rows.map((r) => r.year * 12 + r.month - 1));
  const min = Math.min(...have);
  const max = Math.max(...have);
  const out: string[] = [];
  for (let k = min; k <= max; k++) if (!have.has(k)) out.push(ymKey(Math.floor(k / 12), (k % 12) + 1));
  return out;
}
