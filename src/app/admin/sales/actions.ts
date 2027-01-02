"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { prisma } from "@/lib/prisma";
import { isAdmin } from "@/lib/require-admin";
import { saveOnce } from "@/lib/save-once";
import { SIZE_CODES } from "@/lib/sales-codes";
import {
  asDate,
  ensureMonthReport,
  monthReports,
  nextReceiptCode,
  previewReplace,
  refreshReport,
  replaceMonth,
  SHEETS_FILENAME,
} from "@/lib/sales-entries";
import { cleanCustomerName, customerIdFor } from "@/lib/sales-customers";
import { paidSum } from "@/lib/sales-ledger";
import { duplicateQuestion, findTwinReceipt, receiptStamp } from "@/lib/nota";
import { isDateInMonth, isValidYearMonth, maxEntryDate } from "@/lib/sales-month";
import { templateInsight } from "@/lib/sales-insight";
import { monthLabel } from "@/lib/months";
import { DEMO_LOCKED_MESSAGE, isDemoMode } from "@/lib/demo/guard";
import { getSheets, isSheetsConfigured, parseSpreadsheetId, SheetsError } from "@/lib/google-sheets";
import { parseOutcome, type PhotoOutcome } from "@/lib/nota-photo/outcome";
import { savePhotoOutcome } from "@/lib/ai/feedback";
import { autoPushYears, laterYears, pullMonth, pushYear } from "@/lib/sales-sheet-sync";

// id: the saved receipt (new or edited), e.g. to open its invoice right away.
// duplicate: not saved because the same receipt seems to exist already; the
// form asks, then sends it again with allowDuplicate.
export type ReceiptState = { ok: boolean; error?: string; id?: number; duplicate?: boolean };

export type ReceiptLineInput = {
  flavorId: string;
  sizeLabel: string;
  qty: number;
  unitPrice: number;
};

export type ReceiptInput = {
  id?: number; // set when editing
  seen?: string; // editing: the receipt as the form was opened with (receiptStamp)
  year: number;
  month: number;
  date: string; // YYYY-MM-DD
  customer: string; // "Nama Toko"
  note?: string; // "Keterangan"
  debt?: number; // "Piutang awal": left unpaid at the sale, 0..receipt total
  lines: ReceiptLineInput[];
  allowDuplicate?: boolean; // the admin confirmed it really is a second receipt
  requestKey?: string; // new receipts: the same for every try (lib/save-once.ts)
  photo?: { callId: string; outcome: PhotoOutcome }; // filled in from a photo: what the admin changed
};

const MAX_LINES = 50;

// Undoes the save, so the key is still free when the admin confirms.
class TwinReceipt extends Error {}

function revalidate() {
  revalidatePath("/admin/sales", "layout");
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
  const customer = cleanCustomerName(String(input.customer ?? ""));

  const lines = Array.isArray(input.lines) ? input.lines : [];
  if (lines.length === 0) return { ok: false, error: "Isi minimal satu baris penjualan." };
  if (lines.length > MAX_LINES) return { ok: false, error: `Maksimal ${MAX_LINES} baris per nota.` };

  const [flavors, sizes] = await Promise.all([
    prisma.flavor.findMany({ select: { id: true, name: true } }),
    prisma.size.findMany({ select: { label: true } }),
  ]);
  const flavorName = new Map(flavors.map((f) => [f.id, f.name]));
  const sizeOk = new Set([...sizes.map((s) => s.label), ...SIZE_CODES.map((c) => c.label)]);

  const rows: { flavor: string; size: string; qty: number; unitPrice: number; amount: number }[] = [];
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
  const note = String(input.note ?? "").trim().slice(0, 200);
  const total = rows.reduce((s, r) => s + r.amount, 0);
  const debt = Number(input.debt ?? 0);
  if (!Number.isInteger(debt) || debt < 0) return { ok: false, error: "Piutang tidak valid." };
  if (debt > total) return { ok: false, error: "Piutang tidak boleh lebih dari total nota." };
  const customerId = await customerIdFor(customer);
  let savedId: number;

  if (input.id) {
    const id = Number(input.id);
    // The receipt stays locked until it is saved, like in addPayment: a payment
    // from another phone can't come in between the check and the new amount.
    const edited = await prisma.$transaction(async (tx): Promise<{ error: string } | { reportId: number }> => {
      await tx.$queryRaw`SELECT id FROM "SalesReceipt" WHERE id = ${id} FOR UPDATE`;
      const existing = await tx.salesReceipt.findUnique({
        where: { id },
        include: { report: true, payments: { select: { amount: true } }, records: { orderBy: { id: "asc" } } },
      });
      if (!existing || existing.report.periodYear !== ym.year || existing.report.periodMonth !== ym.month) {
        return { error: "Nota ini sudah tidak ada. Mungkin dihapus admin lain." };
      }
      const now = receiptStamp({ ...existing, date: existing.date?.toISOString().slice(0, 10) ?? null, lines: existing.records });
      if (input.seen !== undefined && input.seen !== now) {
        return { error: "Nota ini baru saja diubah admin lain. Tekan Batal, lihat isinya yang baru, lalu ubah lagi kalau masih perlu." };
      }
      const paid = paidSum(existing.payments);
      if (debt < paid) {
        return {
          error: `Sudah ada pembayaran piutang ${paid.toLocaleString("id-ID")} untuk nota ini. Piutang awal tidak boleh kurang dari itu; hapus pembayarannya dulu kalau salah catat.`,
        };
      }
      const code = existing.code || (await nextReceiptCode(ym, tx));
      await tx.salesReceipt.update({ where: { id }, data: { code, date, customer, customerId, note, debt } });
      await tx.salesRecord.deleteMany({ where: { receiptId: id } });
      await tx.salesRecord.createMany({ data: rows.map((r) => ({ ...r, reportId: existing.reportId, receiptId: id })) });
      return { reportId: existing.reportId };
    });
    if ("error" in edited) return { ok: false, error: edited.error };
    await refreshReport(edited.reportId);
    savedId = id;
  } else {
    // The most common slip when moving from a spreadsheet: the same receipt
    // entered twice (saved twice, or typed again). Ask before saving it.
    // Nameless sales (walk-in buyers) often repeat on purpose, so only named
    // shops are checked.
    const reportId = await ensureMonthReport(ym);
    // One new receipt at a time per month (the month's report stays locked until
    // the transaction ends), so two phones saving at once can't both pass the twin check or
    // take the same next number.
    const content = [ym, String(input.date), customer, note, debt, rows];
    const saved = await saveOnce({ key: input.requestKey, action: "saveReceipt", content }, async (tx) => {
      await tx.$queryRaw`
        SELECT id FROM "SalesReport" WHERE "periodYear" = ${ym.year} AND "periodMonth" = ${ym.month} ORDER BY id FOR UPDATE`;
      if (!input.allowDuplicate && customer) {
        const sameDay = await tx.salesReceipt.findMany({
          where: { date, ...(customerId ? { customerId } : { customer }) },
          select: { code: true, records: { select: { amount: true } } },
        });
        const twin = findTwinReceipt(sameDay, total);
        if (twin) throw new TwinReceipt(twin.code);
      }
      const code = await nextReceiptCode(ym, tx);
      const created = await tx.salesReceipt.create({
        data: { reportId, code, date, customer, customerId, note, debt, records: { create: rows.map((r) => ({ ...r, reportId })) } },
        select: { id: true },
      });
      return created.id;
    }).catch((e: unknown) => {
      if (e instanceof TwinReceipt) return { twin: e.message };
      throw e;
    });
    if ("twin" in saved) {
      return { ok: false, duplicate: true, error: duplicateQuestion(saved.twin, customer, total) };
    }
    if (!saved.ok) return saved;
    await refreshReport(reportId);
    savedId = saved.id!;
  }

  revalidate();
  // Keep the Google Sheets book in step (the year's piutang list shows older
  // years' receipts too, so later linked years are refreshed as well).
  after(() => autoPushYears(ym.year, ...laterYears(ym.year)));
  const outcome = parseOutcome(input.photo?.outcome);
  if (outcome) after(() => savePhotoOutcome(String(input.photo?.callId), outcome));
  return { ok: true, id: savedId };
}

export async function deleteReceipt(id: number): Promise<ReceiptState> {
  if (!(await isAdmin())) return { ok: false, error: "Tidak diizinkan." };
  const receipt = await prisma.salesReceipt.findUnique({
    where: { id: Number(id) },
    include: { report: { select: { periodYear: true } }, payments: { select: { date: true } } },
  });
  if (!receipt) return { ok: false, error: "Nota sudah tidak ada." };
  await prisma.salesReceipt.delete({ where: { id: receipt.id } }); // lines and payments cascade
  await refreshReport(receipt.reportId);
  revalidate();
  const year = receipt.report.periodYear;
  after(() => autoPushYears(year, ...laterYears(year), ...receipt.payments.map((p) => p.date.getUTCFullYear())));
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
// `payments`: piutang payments recorded in the month; `droppedPayments` of them
// would be deleted by replacing it (see previewReplace).
type MonthTotals = { amount: number; qty: number; receipts: number; payments?: number; droppedPayments?: number };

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
    revalidatePath("/admin/sheets");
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
  revalidatePath("/admin/sheets");
  return { ok: true };
}

export async function pushToSheet(year: number): Promise<SheetState> {
  if (!(await isAdmin())) return { ok: false, error: "Tidak diizinkan." };
  if (!isValidYearMonth(Number(year), 1)) return { ok: false, error: "Tahun tidak valid." };
  try {
    const { receipts } = await pushYear(Number(year));
    revalidatePath("/admin/sales");
    revalidatePath("/admin/sheets");
    return { ok: true, message: `Google Sheets ${year} diperbarui (${receipts} nota).` };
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
      const ids = existing.map((r) => r.id);
      const [receipts, { payments, droppedPayments }] = await Promise.all([
        prisma.salesReceipt.count({ where: { reportId: { in: ids } } }),
        previewReplace(ym, parsed),
      ]);
      return {
        ok: false,
        conflict: {
          web: {
            amount: existing.reduce((s, r) => s + r.totalAmount, 0),
            qty: existing.reduce((s, r) => s + r.totalQty, 0),
            receipts,
            payments,
            droppedPayments,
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
    const { droppedPayments } = await replaceMonth(ym, {
      filename: SHEETS_FILENAME,
      records: parsed.records,
      receipts,
      skippedRowNums: parsed.skippedRowNumbers,
      aiSummary: templateInsight(parsed.aggregates, monthLabel(ym.month, ym.year)),
    });
    revalidate();
    after(() => autoPushYears(ym.year, ...laterYears(ym.year)));
    const skipped = parsed.skippedRowNumbers.length;
    return {
      ok: true,
      message:
        `${parsed.receipts.length} nota diambil dari tab "${parsed.tab}".` +
        (skipped ? ` ${skipped} baris dilewati (baris ${parsed.skippedRowNumbers.slice(0, 10).join(", ")}).` : "") +
        (droppedPayments ? ` ${droppedPayments} pembayaran piutang ikut terhapus karena ID notanya tidak ada lagi.` : ""),
    };
  } catch (e) {
    return sheetError(e);
  }
}
