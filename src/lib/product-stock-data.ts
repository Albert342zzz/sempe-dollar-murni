import { prisma } from "@/lib/prisma";
import type { SqlNumber } from "@/lib/database-provider";
import { dayNumber, dayOrMonthStart } from "@/lib/sales-month";
import type { StockMove, StockSale } from "@/lib/product-stock";

const iso = (d: Date) => d.toISOString().slice(0, 10);

// Product movements and per-day sales (from the receipts) before `until`,
// keyed "flavorId|sizeId". Sales lines are matched by flavor name and size
// label; a line without a receipt date counts on the 1st of its month.
export async function loadStockLedger(until: string): Promise<{ moves: StockMove[]; sales: StockSale[] }> {
  const end = new Date(`${until}T00:00:00Z`);
  const [flavors, sizes, movements, sold] = await Promise.all([
    prisma.flavor.findMany({ select: { id: true, name: true } }),
    prisma.size.findMany({ select: { id: true, label: true } }),
    prisma.productMovement.findMany({
      where: { date: { lt: end } },
      select: { date: true, flavorId: true, sizeId: true, type: true, qty: true },
    }),
    prisma.$queryRaw<{ date: Date | null; year: number; month: number; flavor: string; size: string; qty: SqlNumber }[]>`
      SELECT rc."date", r."periodYear" AS "year", r."periodMonth" AS "month",
             s."flavor", s."size", SUM(s."qty") AS "qty"
      FROM "SalesRecord" s
      JOIN "SalesReport" r ON r."id" = s."reportId"
      LEFT JOIN "SalesReceipt" rc ON rc."id" = s."receiptId"
      WHERE rc."date" < ${end}
         OR (rc."date" IS NULL AND r."periodYear" * 10000 + r."periodMonth" * 100 + 1 < ${dayNumber(until)})
      GROUP BY 1, 2, 3, 4, 5`,
  ]);
  const flavorId = new Map(flavors.map((f) => [f.name, f.id]));
  const sizeId = new Map(sizes.map((s) => [s.label, s.id]));
  const sales: StockSale[] = [];
  for (const r of sold) {
    const f = flavorId.get(r.flavor);
    const s = sizeId.get(r.size);
    if (f && s) sales.push({ date: dayOrMonthStart(r), key: `${f}|${s}`, qty: Number(r.qty) });
  }
  return {
    moves: movements.map((m) => ({ date: iso(m.date), key: `${m.flavorId}|${m.sizeId}`, type: m.type, qty: m.qty })),
    sales,
  };
}
