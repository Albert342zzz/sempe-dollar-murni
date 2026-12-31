// Server-side storage for sales, one report per month.
// Used by web entry (per receipt / "nota"), the Excel upload and Google Sheets
// sync, so all of them keep the same rule: a month's sales live in ONE report.

import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { aggregate, type ParsedRecord, type ParsedReceipt } from "@/lib/sales-parser";
import { templateInsight } from "@/lib/sales-insight";
import { monthLabel } from "@/lib/months";
import type { YearMonth } from "@/lib/sales-month";
import { carryPayments, nextReceiptSeq, planReceiptCodes, receiptCode } from "@/lib/sales-ledger";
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
export async function nextReceiptCode(
  ym: YearMonth,
  db: Pick<Prisma.TransactionClient, "salesReceipt"> = prisma,
): Promise<string> {
  const used = await db.salesReceipt.findMany({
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

type NewMonthData = { records: ParsedRecord[]; receipts: ParsedReceipt[] };

// ID Nota and piutang awal for each incoming receipt. Piutang is capped at the
// receipt total, since a receipt can't owe more than it costs.
function planReceipts(ym: YearMonth, input: NewMonthData) {
  const totals: number[] = [];
  for (const r of input.records) {
    if (r.receipt !== undefined) totals[r.receipt] = (totals[r.receipt] ?? 0) + r.amount;
  }
  const codes = planReceiptCodes(input.receipts.map((r) => r.code), ym.year, ym.month);
  return input.receipts.map((r, i) => ({
    ...codes[i],
    debt: Math.min(Math.max(0, Math.round(r.debt ?? 0)), totals[i] ?? 0),
  }));
}

const paymentsOfMonth = (ym: YearMonth) => ({
  receipt: { report: { periodYear: ym.year, periodMonth: ym.month } },
});

// Before replacing a month: how many payments are recorded in it, and how many
// of them would be lost because the new data has no receipt with the same ID
// Nota (see carryPayments). Shown to the admin before they choose "replace".
export async function previewReplace(
  ym: YearMonth,
  input: NewMonthData
): Promise<{ payments: number; droppedPayments: number }> {
  const old = await prisma.salesPayment.findMany({
    where: paymentsOfMonth(ym),
    select: { amount: true, receipt: { select: { code: true } } },
    orderBy: [{ date: "asc" }, { id: "asc" }],
  });
  const targets = carryPayments(
    old.map((p) => ({ code: p.receipt?.code ?? "", amount: p.amount })),
    planReceipts(ym, input)
  );
  return { payments: old.length, droppedPayments: targets.filter((t) => t === null).length };
}

// Replace everything stored for a month with a new set of receipts and records
// (Excel upload or Sheets import after the admin chose "replace").
// A payment recorded in the web stays when the new data has a receipt with the
// same ID Nota taken from the file (re-importing the web's own book); others
// are dropped with their receipt, and the count is returned so the admin can
// be told.
export async function replaceMonth(
  ym: YearMonth,
  input: NewMonthData & {
    filename: string;
    skippedRowNums: number[];
    aiSummary: string;
  }
): Promise<{ reportId: number; droppedPayments: number }> {
  const a = aggregate(input.records, input.skippedRowNums.length);
  const plan = planReceipts(ym, input);
  const customerIds = await customerIdsFor(input.receipts.map((r) => r.customer));

  return prisma.$transaction(
    async (tx) => {
      const oldPayments = await tx.salesPayment.findMany({
        where: paymentsOfMonth(ym),
        select: { date: true, amount: true, method: true, note: true, createdAt: true, receipt: { select: { code: true } } },
        orderBy: [{ date: "asc" }, { id: "asc" }],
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
      await tx.salesReceipt.createMany({
        data: input.receipts.map((r, i) => ({
          reportId: report.id,
          date: r.date ? asDate(r.date) : null,
          code: plan[i].code,
          customer: cleanCustomerName(r.customer),
          customerId: customerIds.get(customerKey(r.customer)) ?? null,
          note: (r.note ?? "").slice(0, 200),
          debt: plan[i].debt,
        })),
      });
      // The ids follow the order of the list (MySQL can't return them).
      const created = await tx.salesReceipt.findMany({ where: { reportId: report.id }, select: { id: true }, orderBy: { id: "asc" } });
      // Re-attach payments to the receipt with the same ID from the file.
      const targets = carryPayments(
        oldPayments.map((p) => ({ code: p.receipt?.code ?? "", amount: p.amount })),
        plan
      );
      const kept = oldPayments.flatMap((p, i) => {
        const target = targets[i];
        if (target === null) return [];
        return [{ receiptId: created[target].id, date: p.date, amount: p.amount, method: p.method, note: p.note, createdAt: p.createdAt }];
      });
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
