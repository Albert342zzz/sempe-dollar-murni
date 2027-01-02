// Reads the sales behind "Omset per Toko" (server only).

import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { NO_SHOP, type ShopSale } from "@/lib/shop-sales";

// A sale counts in the month of its report, like in Laporan.
export async function loadShopSales(period: Prisma.SalesReportWhereInput, shopId?: number): Promise<ShopSale[]> {
  const [reports, groups] = await Promise.all([
    prisma.salesReport.findMany({ where: period, select: { id: true, periodYear: true, periodMonth: true } }),
    prisma.salesRecord.groupBy({
      by: ["reportId", "receiptId"],
      where: { report: period, ...(shopId ? { receipt: { customerId: shopId } } : {}) },
      _sum: { qty: true, amount: true },
    }),
  ]);
  const receipts = await prisma.salesReceipt.findMany({
    where: { report: period, customerId: shopId ?? { not: null } },
    select: { id: true, customerId: true, customerRef: { select: { name: true } } },
  });
  const report = new Map(reports.map((r) => [r.id, r]));
  const receipt = new Map(receipts.map((r) => [r.id, r]));
  return groups.flatMap((g) => {
    const r = report.get(g.reportId);
    if (!r) return [];
    const shop = g.receiptId === null ? undefined : receipt.get(g.receiptId);
    return [
      {
        shopId: shop?.customerId ?? null,
        shop: shop?.customerRef?.name ?? NO_SHOP,
        receiptId: g.receiptId,
        year: r.periodYear,
        month: r.periodMonth,
        qty: g._sum.qty ?? 0,
        amount: g._sum.amount ?? 0,
      },
    ];
  });
}

