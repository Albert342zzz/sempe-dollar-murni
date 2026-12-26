// get_sales_summary: the numbers behind the admin assistant's sales answers.
//
// Rule for every assistant tool: CODE computes, the model only explains.
// The model never adds up rupiah itself; it calls this tool and reads the
// result, so the totals always match the Laporan pages.

import { prisma } from "@/lib/prisma";
import { aggregate } from "@/lib/sales-parser";
import { MONTH_NAMES, monthLabel } from "@/lib/months";

export type SummaryPeriod = { year: number; month?: number };

export type SummaryRecord = { month: number; flavor: string; size: string; qty: number; amount: number };
export type SummaryReceipt = { month: number; debt: number; paid: number; hasCustomer: boolean };
type Share = { label: string; qty: number; amount: number; sharePct: number };

export type SalesSummary =
  | { found: false; period: string }
  | {
      found: true;
      period: string;
      // Only for a year: the months that have sales. A year with one month of
      // data must not be read as a full year.
      monthsWithSales?: string[];
      // Only for a year: sales per month, best month first. Without it the model
      // asked for 12 months one by one and sometimes picked the wrong best one.
      byMonth?: { label: string; qty: number; amount: number }[];
      totalAmount: number;
      totalQty: number;
      // null: the sales were uploaded as monthly totals, so the receipts and
      // debts are unknown. Never 0, which would mean "nobody owes anything".
      receipts: null | {
        // Only for a year: the only months these receipts come from. The name
        // says "only" on purpose: called "months", the model left it out and
        // presented December's receipts as the whole year's.
        onlyFromMonths?: string[];
        count: number;
        // Receipts with a shop name; shop names themselves are not sent here.
        withShop: number;
        // Still unpaid on this period's receipts (piutang awal minus payments):
        // how many receipts, and how much together.
        unpaidCount: number;
        unpaidAmount: number;
      };
      // Every flavor, best seller first, so "the slowest" can be answered too.
      byFlavor: Share[];
      bySize: Share[];
    };

const monthNames = (rows: { month: number }[]) =>
  [...new Set(rows.map((r) => r.month))].sort((a, b) => a - b).map((m) => MONTH_NAMES[m - 1]);

function perMonth(records: SummaryRecord[]) {
  const months = new Map<number, { label: string; qty: number; amount: number }>();
  for (const r of records) {
    const m = months.get(r.month) ?? { label: MONTH_NAMES[r.month - 1], qty: 0, amount: 0 };
    months.set(r.month, { ...m, qty: m.qty + r.qty, amount: m.amount + r.amount });
  }
  return [...months.values()].sort((a, b) => b.amount - a.amount);
}

export function periodLabel({ year, month }: SummaryPeriod): string {
  return month ? monthLabel(month, year) : `Tahun ${year}`;
}

const share = (part: number, total: number) =>
  total > 0 ? Math.round((part / total) * 1000) / 10 : 0;

// Pure: turns stored rows into the summary the model reads. Tested on its own.
export function summarize(
  period: SummaryPeriod,
  records: SummaryRecord[],
  receipts: SummaryReceipt[],
): SalesSummary {
  const label = periodLabel(period);
  if (records.length === 0) return { found: false, period: label };

  // aggregate() is the same function the Laporan pages use; unitPrice is unused there.
  const a = aggregate(records.map(({ flavor, size, qty, amount }) => ({ flavor, size, qty, amount, unitPrice: 0 })), 0);
  const wholeYear = period.month === undefined;
  const withShare = (b: { label: string; qty: number; amount: number }) => ({
    label: b.label,
    qty: b.qty,
    amount: b.amount,
    sharePct: share(b.amount, a.totalAmount),
  });

  return {
    found: true,
    period: label,
    ...(wholeYear ? { monthsWithSales: monthNames(records), byMonth: perMonth(records) } : {}),
    totalAmount: a.totalAmount,
    totalQty: a.totalQty,
    receipts:
      receipts.length === 0
        ? null
        : {
            ...(wholeYear ? { onlyFromMonths: monthNames(receipts) } : {}),
            count: receipts.length,
            withShop: receipts.filter((r) => r.hasCustomer).length,
            unpaidCount: receipts.filter((r) => r.debt > r.paid).length,
            unpaidAmount: receipts.reduce((sum, r) => sum + Math.max(0, r.debt - r.paid), 0),
          },
    byFlavor: a.byFlavor.map(withShare),
    bySize: a.bySize.map(withShare),
  };
}

export async function getSalesSummary(period: SummaryPeriod): Promise<SalesSummary> {
  const where = {
    periodYear: period.year,
    ...(period.month ? { periodMonth: period.month } : {}),
  };
  const [records, receipts] = await Promise.all([
    prisma.salesRecord.findMany({
      where: { report: where },
      select: { flavor: true, size: true, qty: true, amount: true, report: { select: { periodMonth: true } } },
    }),
    prisma.salesReceipt.findMany({
      where: { report: where },
      select: { debt: true, customer: true, payments: { select: { amount: true } }, report: { select: { periodMonth: true } } },
    }),
  ]);

  return summarize(
    period,
    records.map(({ report, ...r }) => ({ ...r, month: report.periodMonth })),
    receipts.map((r) => ({
      month: r.report.periodMonth,
      debt: r.debt,
      paid: r.payments.reduce((sum, p) => sum + p.amount, 0),
      hasCustomer: r.customer.trim() !== "",
    })),
  );
}
