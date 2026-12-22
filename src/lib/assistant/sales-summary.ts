// get_sales_summary: the numbers behind the admin assistant's sales answers.
//
// Rule for every assistant tool: CODE computes, the model only explains.
// The model never adds up rupiah itself; it calls this tool and reads the
// result, so the totals always match the Laporan pages.

import { prisma } from "@/lib/prisma";
import { aggregate } from "@/lib/sales-parser";
import { monthLabel } from "@/lib/months";

export type SummaryPeriod = { year: number; month?: number };

export type SummaryRecord = { flavor: string; size: string; qty: number; amount: number };
export type SummaryReceipt = { debt: number; paid: number; hasCustomer: boolean };

export type SalesSummary =
  | { found: false; period: string }
  | {
      found: true;
      period: string;
      totalAmount: number;
      totalQty: number;
      receipts: number;
      // Receipts with a shop name; shop names themselves are not sent here.
      receiptsWithShop: number;
      // Still unpaid on this period's receipts (piutang awal minus payments).
      unpaid: number;
      topFlavors: { label: string; qty: number; amount: number; sharePct: number }[];
      bySize: { label: string; qty: number; amount: number; sharePct: number }[];
    };

const TOP_FLAVORS = 5;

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
  const a = aggregate(records.map((r) => ({ ...r, unitPrice: 0 })), 0);
  const withShare = (b: { label: string; qty: number; amount: number }) => ({
    label: b.label,
    qty: b.qty,
    amount: b.amount,
    sharePct: share(b.amount, a.totalAmount),
  });

  return {
    found: true,
    period: label,
    totalAmount: a.totalAmount,
    totalQty: a.totalQty,
    receipts: receipts.length,
    receiptsWithShop: receipts.filter((r) => r.hasCustomer).length,
    unpaid: receipts.reduce((sum, r) => sum + Math.max(0, r.debt - r.paid), 0),
    topFlavors: a.byFlavor.slice(0, TOP_FLAVORS).map(withShare),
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
      select: { flavor: true, size: true, qty: true, amount: true },
    }),
    prisma.salesReceipt.findMany({
      where: { report: where },
      select: { debt: true, customer: true, payments: { select: { amount: true } } },
    }),
  ]);

  return summarize(
    period,
    records,
    receipts.map((r) => ({
      debt: r.debt,
      paid: r.payments.reduce((sum, p) => sum + p.amount, 0),
      hasCustomer: r.customer.trim() !== "",
    })),
  );
}
