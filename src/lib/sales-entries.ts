// Server-side storage for sales, one report per month.
// Used by web entry (per receipt / "nota"), the Excel upload and Google Sheets
// sync, so all of them keep the same rule: a month's sales live in ONE report.

import { prisma } from "@/lib/prisma";
import { aggregate, type ParsedRecord, type ParsedReceipt } from "@/lib/sales-parser";
import { templateInsight } from "@/lib/sales-insight";
import { monthLabel } from "@/lib/months";
import type { YearMonth } from "@/lib/sales-month";

export const WEB_FILENAME = "Input web";
export const SHEETS_FILENAME = "Google Sheets";

export const asDate = (iso: string) => new Date(`${iso}T00:00:00Z`);

// Reports for a month, newest first. Normally 0 or 1; older data may have more.
export function monthReports({ year, month }: YearMonth) {
  return prisma.salesReport.findMany({
    where: { periodYear: year, periodMonth: month },
    orderBy: { uploadedAt: "desc" },
  });
}

// The report web entries go into: the month's newest report, created if missing.
export async function ensureMonthReport(ym: YearMonth): Promise<number> {
  const [existing] = await monthReports(ym);
  if (existing) return existing.id;
  const report = await prisma.salesReport.create({
    data: {
      filename: WEB_FILENAME,
      periodMonth: ym.month,
      periodYear: ym.year,
      totalAmount: 0,
      totalQty: 0,
      validRows: 0,
      skippedRows: 0,
      skippedRowNums: [],
    },
  });
  return report.id;
}

// Recompute a report's stored totals and template summary after its records
// changed. Empty receipts are dropped, and an empty report is removed so
// analytics don't see a zero month.
export async function refreshReport(reportId: number): Promise<void> {
  await prisma.salesReceipt.deleteMany({ where: { reportId, records: { none: {} } } });
  const report = await prisma.salesReport.findUnique({
    where: { id: reportId },
    include: { records: true },
  });
  if (!report) return;
  if (report.records.length === 0) {
    await prisma.salesReport.delete({ where: { id: reportId } });
    return;
  }
  const a = aggregate(report.records, report.skippedRows);
  await prisma.salesReport.update({
    where: { id: reportId },
    data: {
      totalAmount: a.totalAmount,
      totalQty: a.totalQty,
      validRows: a.validRows,
      // Data changed, so an older (AI) summary no longer matches. The template
      // is free; the admin can ask for a fresh AI summary on the report page.
      aiSummary: templateInsight(a, monthLabel(report.periodMonth, report.periodYear)),
    },
  });
}

// Replace everything stored for a month with a new set of receipts and records
// (Excel upload or Sheets import after the admin chose "replace").
export async function replaceMonth(
  ym: YearMonth,
  input: {
    filename: string;
    records: ParsedRecord[];
    receipts: ParsedReceipt[];
    skippedRowNums: number[];
    aiSummary: string;
  }
): Promise<number> {
  const a = aggregate(input.records, input.skippedRowNums.length);
  return prisma.$transaction(
    async (tx) => {
      await tx.salesReport.deleteMany({ where: { periodYear: ym.year, periodMonth: ym.month } });
      const report = await tx.salesReport.create({
        data: {
          filename: input.filename,
          periodMonth: ym.month,
          periodYear: ym.year,
          totalAmount: a.totalAmount,
          totalQty: a.totalQty,
          validRows: a.validRows,
          skippedRows: a.skippedRows,
          skippedRowNums: input.skippedRowNums,
          aiSummary: input.aiSummary,
        },
      });
      const created = input.receipts.length
        ? await tx.salesReceipt.createManyAndReturn({
            data: input.receipts.map((r) => ({
              reportId: report.id,
              date: r.date ? asDate(r.date) : null,
              customer: r.customer,
            })),
            select: { id: true },
          })
        : [];
      await tx.salesRecord.createMany({
        data: input.records.map((r) => ({
          reportId: report.id,
          receiptId: r.receipt !== undefined ? created[r.receipt]?.id ?? null : null,
          flavor: r.flavor,
          size: r.size,
          qty: r.qty,
          unitPrice: r.unitPrice,
          amount: r.amount,
        })),
      });
      return report.id;
    },
    { timeout: 30_000 }
  );
}
