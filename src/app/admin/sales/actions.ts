"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { prisma } from "@/lib/prisma";
import { isAdmin } from "@/lib/require-admin";
import { SIZE_CODES } from "@/lib/sales-codes";
import {
  asDate,
  ensureMonthReport,
  monthReports,
  refreshReport,
  replaceMonth,
  SHEETS_FILENAME,
} from "@/lib/sales-entries";
import { isDateInMonth, isValidYearMonth, maxEntryDate } from "@/lib/sales-month";
import { templateInsight } from "@/lib/sales-insight";
import { monthLabel } from "@/lib/months";
import { DEMO_LOCKED_MESSAGE, isDemoMode } from "@/lib/demo/guard";
import { getSheets, isSheetsConfigured, parseSpreadsheetId, SheetsError } from "@/lib/google-sheets";
import { autoPushMonth, pullMonth, pushMonth } from "@/lib/sales-sheet-sync";

export type ReceiptState = { ok: boolean; error?: string };

export type ReceiptLineInput = {
  flavorId: string;
  sizeLabel: string;
  qty: number;
  unitPrice: number;
};

export type ReceiptInput = {
  id?: number; // set when editing
  year: number;
  month: number;
  date: string; // YYYY-MM-DD
  customer: string; // "Nama Toko"
  lines: ReceiptLineInput[];
};

const MAX_LINES = 50;

function revalidate() {
  revalidatePath("/admin/sales");
  revalidatePath("/admin/reports", "layout");
  revalidatePath("/admin");
  revalidatePath("/admin/analytics");
}

export async function saveReceipt(input: ReceiptInput): Promise<ReceiptState> {
  if (!(await isAdmin())) return { ok: false, error: "Tidak diizinkan." };

  const ym = { year: Number(input.year), month: Number(input.month) };
  if (!isValidYearMonth(ym.year, ym.month)) return { ok: false, error: "Periode tidak valid." };
  if (!isDateInMonth(String(input.date), ym)) return { ok: false, error: "Tanggal harus di bulan yang dipilih." };
  const latest = maxEntryDate();
  if (latest && String(input.date) > latest) return { ok: false, error: "Tanggal tidak boleh melewati hari ini." };
  const customer = String(input.customer ?? "").trim().slice(0, 100);

  const lines = Array.isArray(input.lines) ? input.lines : [];
  if (lines.length === 0) return { ok: false, error: "Isi minimal satu baris penjualan." };
  if (lines.length > MAX_LINES) return { ok: false, error: `Maksimal ${MAX_LINES} baris per nota.` };

  const [flavors, sizes] = await Promise.all([
    prisma.flavor.findMany({ select: { id: true, name: true } }),
    prisma.size.findMany({ select: { label: true } }),
  ]);
  const flavorName = new Map(flavors.map((f) => [f.id, f.name]));
  const sizeOk = new Set([...sizes.map((s) => s.label), ...SIZE_CODES.map((c) => c.label)]);

  const rows = [];
  for (const [i, line] of lines.entries()) {
    const n = i + 1;
    const qty = Number(line.qty);
    const unitPrice = Number(line.unitPrice);
    const flavor = flavorName.get(String(line.flavorId));
    if (!flavor) return { ok: false, error: `Baris ${n}: rasa tidak ditemukan.` };
    if (!sizeOk.has(String(line.sizeLabel))) return { ok: false, error: `Baris ${n}: ukuran tidak ditemukan.` };
    if (!Number.isInteger(qty) || qty < 1 || qty > 100_000) return { ok: false, error: `Baris ${n}: jumlah harus angka bulat 1 atau lebih.` };
    if (!Number.isInteger(unitPrice) || unitPrice < 0 || unitPrice > 100_000_000) return { ok: false, error: `Baris ${n}: harga satuan tidak valid.` };
    rows.push({ flavor, size: String(line.sizeLabel), qty, unitPrice, amount: qty * unitPrice });
  }

  const date = asDate(String(input.date));

  if (input.id) {
    const existing = await prisma.salesReceipt.findUnique({
      where: { id: Number(input.id) },
      include: { report: true },
    });
    if (!existing || existing.report.periodYear !== ym.year || existing.report.periodMonth !== ym.month) {
      return { ok: false, error: "Nota tidak ditemukan. Muat ulang halaman." };
    }
    // Replace the receipt's lines in one go.
    await prisma.$transaction([
      prisma.salesReceipt.update({ where: { id: existing.id }, data: { date, customer } }),
      prisma.salesRecord.deleteMany({ where: { receiptId: existing.id } }),
      prisma.salesRecord.createMany({
        data: rows.map((r) => ({ ...r, reportId: existing.reportId, receiptId: existing.id })),
      }),
    ]);
    await refreshReport(existing.reportId);
  } else {
    const reportId = await ensureMonthReport(ym);
    await prisma.salesReceipt.create({
      data: { reportId, date, customer, records: { create: rows.map((r) => ({ ...r, reportId })) } },
    });
    await refreshReport(reportId);
  }

  revalidate();
  after(() => autoPushMonth(ym)); // keep the month's Google Sheets tab in step
  return { ok: true };
}

export async function deleteReceipt(id: number): Promise<ReceiptState> {
  if (!(await isAdmin())) return { ok: false, error: "Tidak diizinkan." };
  const receipt = await prisma.salesReceipt.findUnique({
    where: { id: Number(id) },
    include: { report: { select: { periodYear: true, periodMonth: true } } },
  });
  if (!receipt) return { ok: false, error: "Nota sudah tidak ada." };
  await prisma.salesReceipt.delete({ where: { id: receipt.id } }); // lines cascade
  await refreshReport(receipt.reportId);
  revalidate();
  after(() => autoPushMonth({ year: receipt.report.periodYear, month: receipt.report.periodMonth }));
  return { ok: true };
}

// ---- Google Sheets ---------------------------------------------------------

export type SheetState = {
  ok: boolean;
  error?: string;
  message?: string;
  // Pull found data in the web for this month; nothing was changed yet.
  conflict?: { web: MonthTotals; sheet: MonthTotals };
};
type MonthTotals = { amount: number; qty: number; receipts: number };

const sheetError = (e: unknown): SheetState => {
  if (e instanceof SheetsError) return { ok: false, error: e.message };
  console.error("Google Sheets sync failed", e);
  return { ok: false, error: "Gagal terhubung ke Google Sheets. Coba lagi." };
};

export async function linkSpreadsheet(year: number, link: string): Promise<SheetState> {
  if (!(await isAdmin())) return { ok: false, error: "Tidak diizinkan." };
  if (isDemoMode()) return { ok: false, error: DEMO_LOCKED_MESSAGE };
  if (!isSheetsConfigured()) return { ok: false, error: "Google Sheets belum dikonfigurasi di server." };
  if (!isValidYearMonth(Number(year), 1)) return { ok: false, error: "Tahun tidak valid." };
  const spreadsheetId = parseSpreadsheetId(String(link ?? ""));
  if (!spreadsheetId) return { ok: false, error: "Link Google Sheets tidak valid." };

  try {
    const { title } = await getSheets(spreadsheetId); // checks the file is shared with us
    await prisma.salesSpreadsheet.upsert({
      where: { year: Number(year) },
      create: { year: Number(year), spreadsheetId },
      update: { spreadsheetId, lastPushedAt: null },
    });
    revalidatePath("/admin/sales");
    return { ok: true, message: `Terhubung ke "${title}".` };
  } catch (e) {
    return sheetError(e);
  }
}

export async function unlinkSpreadsheet(year: number): Promise<SheetState> {
  if (!(await isAdmin())) return { ok: false, error: "Tidak diizinkan." };
  if (isDemoMode()) return { ok: false, error: DEMO_LOCKED_MESSAGE };
  await prisma.salesSpreadsheet.deleteMany({ where: { year: Number(year) } });
  revalidatePath("/admin/sales");
  return { ok: true };
}

export async function pushToSheet(year: number, month: number): Promise<SheetState> {
  if (!(await isAdmin())) return { ok: false, error: "Tidak diizinkan." };
  const ym = { year: Number(year), month: Number(month) };
  if (!isValidYearMonth(ym.year, ym.month)) return { ok: false, error: "Periode tidak valid." };
  try {
    const { tab, receipts } = await pushMonth(ym);
    revalidatePath("/admin/sales");
    return { ok: true, message: `Tab "${tab}" diperbarui (${receipts} nota).` };
  } catch (e) {
    return sheetError(e);
  }
}

export async function pullFromSheet(year: number, month: number, replace: boolean): Promise<SheetState> {
  if (!(await isAdmin())) return { ok: false, error: "Tidak diizinkan." };
  const ym = { year: Number(year), month: Number(month) };
  if (!isValidYearMonth(ym.year, ym.month)) return { ok: false, error: "Periode tidak valid." };

  try {
    const parsed = await pullMonth(ym);
    const existing = await monthReports(ym);
    if (existing.length && !replace) {
      const receipts = await prisma.salesReceipt.count({ where: { reportId: { in: existing.map((r) => r.id) } } });
      return {
        ok: false,
        conflict: {
          web: {
            amount: existing.reduce((s, r) => s + r.totalAmount, 0),
            qty: existing.reduce((s, r) => s + r.totalQty, 0),
            receipts,
          },
          sheet: {
            amount: parsed.aggregates.totalAmount,
            qty: parsed.aggregates.totalQty,
            receipts: parsed.receipts.length,
          },
        },
      };
    }

    // A date typed outside the month would file the receipt under the wrong
    // day; keep the receipt but drop the date.
    const receipts = parsed.receipts.map((r) => ({
      ...r,
      date: r.date && isDateInMonth(r.date, ym) ? r.date : null,
    }));
    await replaceMonth(ym, {
      filename: SHEETS_FILENAME,
      records: parsed.records,
      receipts,
      skippedRowNums: parsed.skippedRowNumbers,
      aiSummary: templateInsight(parsed.aggregates, monthLabel(ym.month, ym.year)),
    });
    revalidate();
    const skipped = parsed.skippedRowNumbers.length;
    return {
      ok: true,
      message:
        `${parsed.receipts.length} nota diambil dari tab "${parsed.tab}".` +
        (skipped ? ` ${skipped} baris dilewati (baris ${parsed.skippedRowNumbers.slice(0, 10).join(", ")}).` : ""),
    };
  } catch (e) {
    return sheetError(e);
  }
}
