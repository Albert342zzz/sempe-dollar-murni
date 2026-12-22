"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { prisma } from "@/lib/prisma";
import { isAdmin } from "@/lib/require-admin";
import { aggregate } from "@/lib/sales-parser";
import { parseSalesFile } from "@/lib/sales-book-reader";
import { buildInsight } from "@/lib/sales-insight";
import { monthLabel } from "@/lib/months";
import { monthReports, previewReplace, replaceMonth } from "@/lib/sales-entries";
import { autoPushYears, laterYears } from "@/lib/sales-sheet-sync";

export type UploadState = {
  ok: boolean;
  error?: string;
  reportId?: number;
  // Set when the month already has sales: nothing was saved, the admin must
  // choose to replace (resubmit with mode=replace) or keep the old data.
  // `payments` are the piutang payments recorded in the month; the
  // `droppedPayments` of them would be deleted by replacing it.
  conflict?: {
    label: string;
    totalAmount: number;
    totalQty: number;
    sources: string[];
    payments: number;
    droppedPayments: number;
  };
  droppedPayments?: number; // after a replace: payments deleted with it
};

const MAX_BYTES = 5 * 1024 * 1024; // 5 MB

export async function uploadReport(formData: FormData): Promise<UploadState> {
  if (!(await isAdmin())) return { ok: false, error: "Tidak diizinkan." };

  const file = formData.get("file");
  const month = Number(formData.get("month"));
  const year = Number(formData.get("year"));
  const replace = formData.get("mode") === "replace";

  if (!(file instanceof File) || file.size === 0) {
    return { ok: false, error: "File tidak ditemukan." };
  }
  if (!/\.xlsx?$/i.test(file.name)) {
    return { ok: false, error: "Format harus .xlsx atau .xls." };
  }
  if (file.size > MAX_BYTES) {
    return { ok: false, error: "Ukuran file maksimal 5 MB." };
  }
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    return { ok: false, error: "Bulan tidak valid." };
  }
  if (!Number.isInteger(year) || year < 2000 || year > 2100) {
    return { ok: false, error: "Tahun tidak valid." };
  }

  let parsed;
  try {
    const buffer = await file.arrayBuffer();
    parsed = parseSalesFile(buffer, { year, month });
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Gagal membaca file Excel.",
    };
  }

  const { records, receipts, aggregates: a, skippedRowNumbers } = parsed;
  if (records.length === 0) {
    return {
      ok: false,
      error: "Tidak ada baris penjualan yang terbaca. Periksa kembali file.",
    };
  }

  const existing = await monthReports({ year, month });
  if (existing.length > 0 && !replace) {
    const { payments, droppedPayments } = await previewReplace({ year, month }, { records, receipts });
    return {
      ok: false,
      conflict: {
        label: monthLabel(month, year),
        totalAmount: existing.reduce((s, r) => s + r.totalAmount, 0),
        totalQty: existing.reduce((s, r) => s + r.totalQty, 0),
        sources: existing.map((r) => r.filename),
        payments,
        droppedPayments,
      },
    };
  }

  const summary = await buildInsight(a, monthLabel(month, year));
  const { reportId, droppedPayments } = await replaceMonth(
    { year, month },
    { filename: file.name, records, receipts, skippedRowNums: skippedRowNumbers, aiSummary: summary }
  );

  revalidatePath("/admin/reports");
  revalidatePath("/admin/sales");
  after(() => autoPushYears(year, ...laterYears(year)));
  return { ok: true, reportId, droppedPayments };
}

// Records are deleted via cascade (Prisma relation).
export async function deleteReport(id: number): Promise<UploadState> {
  if (!(await isAdmin())) return { ok: false, error: "Tidak diizinkan." };
  const report = await prisma.salesReport.delete({ where: { id } });
  revalidatePath("/admin/reports");
  revalidatePath("/admin/sales");
  after(() => autoPushYears(report.periodYear, ...laterYears(report.periodYear)));
  return { ok: true };
}

export async function regenerateInsight(id: number): Promise<UploadState> {
  if (!(await isAdmin())) return { ok: false, error: "Tidak diizinkan." };

  const report = await prisma.salesReport.findUnique({
    where: { id },
    include: { records: true },
  });
  if (!report) return { ok: false, error: "Laporan tidak ditemukan." };

  const a = aggregate(
    report.records.map((r) => ({
      flavor: r.flavor,
      size: r.size,
      qty: r.qty,
      unitPrice: r.unitPrice,
      amount: r.amount,
    })),
    report.skippedRows
  );

  const summary = await buildInsight(
    a,
    monthLabel(report.periodMonth, report.periodYear)
  );
  await prisma.salesReport.update({
    where: { id },
    data: { aiSummary: summary },
  });

  revalidatePath(`/admin/reports/${id}`);
  return { ok: true, reportId: id };
}
