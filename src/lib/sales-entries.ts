// Server-side storage for sales, one report per month.
// Used by web entry (per receipt / "nota"), the Excel upload and Google Sheets
// sync, so all of them keep the same rule: a month's sales live in ONE report.

import { prisma } from "@/lib/prisma";
import { aggregate, type ParsedRecord, type ParsedReceipt } from "@/lib/sales-parser";
import { templateInsight } from "@/lib/sales-insight";
import { monthLabel } from "@/lib/months";
import type { YearMonth } from "@/lib/sales-month";
import { nextReceiptSeq, receiptCode } from "@/lib/sales-ledger";
import { cleanCustomerName, customerIdsFor, customerKey } from "@/lib/sales-customers";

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

// The next "ID Nota" for a new receipt in the month.
export async function nextReceiptCode(ym: YearMonth): Promise<string> {
  const used = await prisma.salesReceipt.findMany({
    where: { report: { periodYear: ym.year, periodMonth: ym.month } },
    select: { code: true },
  });
  return receiptCode(ym.year, ym.month, nextReceiptSeq(used.map((r) => r.code), ym.year, ym.month));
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
// Payments recorded in the web stay with their receipt when the new data has
// the same ID Nota (re-importing the web's own sheet); others are dropped with
// their receipt, and the count is returned so the admin can be told.
export async function replaceMonth(
  ym: YearMonth,
  input: {
    filename: string;
    records: ParsedRecord[];
    receipts: ParsedReceipt[];
    skippedRowNums: number[];
    aiSummary: string;
  }
): Promise<{ reportId: number; droppedPayments: number }> {
  const a = aggregate(input.records, input.skippedRowNums.length);
  // A receipt can't owe more than it costs.
  const receiptTotals: number[] = [];
  for (const r of input.records) {
    if (r.receipt !== undefined) receiptTotals[r.receipt] = (receiptTotals[r.receipt] ?? 0) + r.amount;
  }
  // Every receipt gets an ID: the one from the file when it fits the month
  // and isn't repeated, else the next free number.
  const prefix = receiptCode(ym.year, ym.month, 0).slice(0, 8);
  const seen = new Set<string>();
  const fileCodes = input.receipts.map((r) => {
    const c = (r.code ?? "").trim();
    if (!c.startsWith(prefix) || seen.has(c)) return "";
    seen.add(c);
    return c;
  });
  const codes: string[] = [];
  for (const c of fileCodes) {
    codes.push(c || receiptCode(ym.year, ym.month, nextReceiptSeq([...fileCodes, ...codes], ym.year, ym.month)));
  }
  const customerIds = await customerIdsFor(input.receipts.map((r) => r.customer));

  return prisma.$transaction(
    async (tx) => {
      const oldPayments = await tx.salesPayment.findMany({
        where: { receipt: { report: { periodYear: ym.year, periodMonth: ym.month } } },
        select: { date: true, amount: true, method: true, note: true, createdAt: true, receipt: { select: { code: true } } },
      });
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
            data: input.receipts.map((r, i) => ({
              reportId: report.id,
              date: r.date ? asDate(r.date) : null,
              code: codes[i],
              customer: cleanCustomerName(r.customer),
              customerId: customerIds.get(customerKey(r.customer)) ?? null,
              note: (r.note ?? "").slice(0, 200),
              debt: Math.min(Math.max(0, Math.round(r.debt ?? 0)), receiptTotals[i] ?? 0),
            })),
            select: { id: true, code: true, debt: true },
          })
        : [];
      // Re-attach payments to the receipt with the same ID, up to what it owes.
      const byCode = new Map(created.map((c) => [c.code, { id: c.id, left: c.debt }]));
      const kept = [];
      for (const p of oldPayments) {
        const target = byCode.get(p.receipt?.code ?? "");
        if (!target || p.amount > target.left) continue;
        target.left -= p.amount;
        kept.push({ receiptId: target.id, date: p.date, amount: p.amount, method: p.method, note: p.note, createdAt: p.createdAt });
      }
      if (kept.length) await tx.salesPayment.createMany({ data: kept });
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
      return { reportId: report.id, droppedPayments: oldPayments.length - kept.length };
    },
    { timeout: 30_000 }
  );
}
