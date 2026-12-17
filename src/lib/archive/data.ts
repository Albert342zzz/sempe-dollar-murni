// Loading the archive (ArchiveMonth) for the analytics, dashboard and Rekap pages.

import { prisma } from "@/lib/prisma";
import { mergeMonthlySales, yearlyTotals, type SalesMonth, type YearTotal } from "@/lib/archive/merge";
import type { ArchiveCosts, ArchiveProduction, ArchiveRow } from "@/lib/archive/types";

type Stored = { year: number; month: number; sales: number | null; costs: unknown; sizeQty: unknown; production: unknown };

const toRow = (r: Stored): ArchiveRow => ({
  year: r.year,
  month: r.month,
  sales: r.sales ?? undefined,
  costs: (r.costs as ArchiveCosts | null) ?? undefined,
  sizeQty: (r.sizeQty as Record<string, number> | null) ?? undefined,
  production: (r.production as ArchiveProduction | null) ?? undefined,
});

export async function loadArchive(where: { year?: number } = {}): Promise<ArchiveRow[]> {
  const rows = await prisma.archiveMonth.findMany({ where, orderBy: [{ year: "asc" }, { month: "asc" }] });
  return rows.map(toRow);
}

export async function archiveYears(): Promise<number[]> {
  const rows = await prisma.archiveMonth.findMany({ distinct: ["year"], select: { year: true }, orderBy: { year: "asc" } });
  return rows.map((r) => r.year);
}

// Every month's sales, detailed books first, archive for the rest; per year too.
export async function salesByMonthAndYear(): Promise<{ months: SalesMonth[]; years: YearTotal[] }> {
  const [reports, archive] = await Promise.all([
    prisma.salesReport.groupBy({ by: ["periodYear", "periodMonth"], _sum: { totalAmount: true, totalQty: true } }),
    loadArchive(),
  ]);
  const months = mergeMonthlySales(
    reports.map((r) => ({ year: r.periodYear, month: r.periodMonth, amount: r._sum.totalAmount ?? 0, qty: r._sum.totalQty ?? 0 })),
    archive,
  );
  return { months, years: yearlyTotals(months) };
}
