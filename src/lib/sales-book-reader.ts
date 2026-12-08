// Reads a month back from the yearly book ("Rincian" + "Nota" tabs, see
// sales-sheet-layout.ts): the Google Sheets import, or an .xlsx downloaded from
// that sheet and uploaded again. Columns are found by their header, so
// reordering columns or adding new ones in Sheets doesn't break the import.

import * as XLSX from "xlsx";
import { MONTH_NAMES } from "@/lib/months";
import { lookupFlavor, lookupSize } from "@/lib/sales-codes";
import { TAB } from "@/lib/sales-sheet-layout";
import {
  aggregate,
  parseSaleDate,
  parseSalesWorkbook,
  type ParseResult,
  type ParsedReceipt,
  type ParsedRecord,
  type Period,
} from "@/lib/sales-parser";

export type BookReceipt = ParsedReceipt & { code: string };
export type BookParseResult = Omit<ParseResult, "receipts"> & { receipts: BookReceipt[] };

export const isBook = (tabNames: string[]) => tabNames.includes(TAB.lines);

const norm = (v: unknown) => String(v ?? "").trim().toLowerCase().replace(/\s+/g, " ");

function toNumber(value: unknown): number {
  if (typeof value === "number") return value;
  const digits = String(value ?? "").replace(/[^\d]/g, "");
  return digits ? parseInt(digits, 10) : 0;
}

// Header row (one of the first rows) and a column lookup by title.
function columns(rows: unknown[][], required: string[]): { headerRow: number; col: (title: string) => number } | null {
  for (let r = 0; r < Math.min(rows.length, 10); r++) {
    const titles = (rows[r] ?? []).map(norm);
    if (required.every((t) => titles.includes(norm(t)))) return { headerRow: r, col: (t) => titles.indexOf(norm(t)) };
  }
  return null;
}

export function parseBookRows(lineRows: unknown[][], receiptRows: unknown[][] | null, period: Period): BookParseResult {
  const lines = columns(lineRows, ["Rasa", "Ukuran", "Jumlah"]);
  if (!lines) throw new Error(`Tab "${TAB.lines}" tidak punya kolom Rasa, Ukuran dan Jumlah di baris judul.`);
  const at = (row: unknown[], title: string) => {
    const i = lines.col(title);
    return i >= 0 ? row[i] : undefined;
  };
  const monthName = norm(MONTH_NAMES[period.month - 1]);

  // Keterangan and piutang awal live on the "Nota" tab, by ID Nota.
  const extra = new Map<string, { note: string; debt: number }>();
  const notaCols = receiptRows ? columns(receiptRows, ["ID Nota"]) : null;
  if (receiptRows && notaCols) {
    for (const row of receiptRows.slice(notaCols.headerRow + 1)) {
      const code = String(row[notaCols.col("ID Nota")] ?? "").trim();
      if (!code) continue;
      const noteCol = notaCols.col("Keterangan");
      const debtCol = notaCols.col("Piutang Awal");
      extra.set(code, {
        note: noteCol >= 0 ? String(row[noteCol] ?? "").trim() : "",
        debt: debtCol >= 0 ? toNumber(row[debtCol]) : 0,
      });
    }
  }

  const records: ParsedRecord[] = [];
  const receipts: BookReceipt[] = [];
  const receiptIndex = new Map<string, number>();
  const skipped: number[] = [];

  lineRows.forEach((row, i) => {
    if (i <= lines.headerRow || !row) return;
    const date = parseSaleDate(at(row, "Tanggal"), period);
    const bulan = norm(at(row, "Bulan"));
    // The row belongs to the month by its "Bulan" cell, else by its date.
    const inMonth = bulan ? bulan === monthName : !!date && date.startsWith(`${period.year}-${String(period.month).padStart(2, "0")}`);
    if (!inMonth) return;

    const rawFlavor = String(at(row, "Rasa") ?? "").trim();
    const rawSize = String(at(row, "Ukuran") ?? "").trim();
    const qty = toNumber(at(row, "Jumlah"));
    if (!rawFlavor && !rawSize && !qty) return; // empty row
    if (!rawFlavor || !rawSize || qty <= 0) {
      skipped.push(i + 1);
      return;
    }
    const unitPrice = toNumber(at(row, "Harga Satuan"));
    const code = String(at(row, "ID Nota") ?? "").trim();
    const customer = String(at(row, "Nama Toko") ?? "").trim();
    const record: ParsedRecord = {
      flavor: lookupFlavor(rawFlavor)?.label ?? rawFlavor,
      size: lookupSize(rawSize)?.label ?? rawSize,
      qty,
      unitPrice,
      amount: qty * unitPrice,
    };

    // Lines of one receipt share its ID; rows typed by hand without an ID are
    // grouped by date + shop. "Tanpa nota" lines stay loose.
    const key = code || (date || customer ? `${date}|${customer.toLowerCase()}` : "");
    if (key && customer.toLowerCase() !== "tanpa nota") {
      let index = receiptIndex.get(key);
      if (index === undefined) {
        index = receipts.length;
        receiptIndex.set(key, index);
        const info = extra.get(code);
        receipts.push({ code, date, customer, note: info?.note ?? "", debt: info?.debt ?? 0 });
      }
      record.receipt = index;
    }
    records.push(record);
  });

  return { records, receipts, aggregates: aggregate(records, skipped.length), skippedRowNumbers: skipped };
}

// Excel upload: a book downloaded from the web's sheet, or the older layouts.
export function parseSalesFile(buffer: ArrayBuffer, period: Period): ParseResult {
  const wb = XLSX.read(buffer, { type: "array", cellDates: true });
  if (!isBook(wb.SheetNames)) return parseSalesWorkbook(buffer, period);
  const grid = (name: string) =>
    wb.Sheets[name] ? XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name], { header: 1, raw: true, blankrows: true }) : null;
  return parseBookRows(grid(TAB.lines)!, grid(TAB.receipts), period);
}
