// Loads a year's monthly profit and loss (server only). Used by the Laba Rugi
// page and by the "Keuangan" Google Sheets book, so both show the same numbers.
import { prisma } from "@/lib/prisma";
import { type SqlNumber } from "@/lib/database-provider";
import { maxEntryDate, monthRange, shiftMonth } from "@/lib/sales-month";
import { toMovement, type Movement } from "@/lib/materials";
import { loadHppData } from "@/lib/hpp-data";
import { hppTable } from "@/lib/hpp";
import { stockValue } from "@/lib/product-stock";
import { loadStockLedger } from "@/lib/product-stock-data";
import { materialValueAt, monthResult, type CostLine, type MonthResult } from "@/lib/profit";

export const ADJUSTMENT = "Penyesuaian saldo";
const first = (year: number, month: number) => monthRange({ year, month }).first;

export type ProfitYear = {
  results: MonthResult[]; // one per month that has started (all 12 while future entry is allowed)
  unvalued: number; // materials without a price at the end
  goodsUnvalued: number; // finished pieces without an HPP at the end
};

export async function loadProfitYear(year: number): Promise<ProfitYear> {
  // null while future entry is allowed (testing): then every month shows.
  const limit = maxEntryDate();
  const from = new Date(Date.UTC(year, 0, 1));
  const to = new Date(Date.UTC(year + 1, 0, 1));
  const months = Array.from({ length: 12 }, (_, i) => i + 1).filter((m) => !limit || first(year, m) <= limit);

  const [reports, categories, spent, purchases, txs, movements, hppData, ledger] = await Promise.all([
    prisma.salesReport.findMany({ where: { periodYear: year }, select: { periodMonth: true, totalAmount: true } }),
    prisma.expenseCategory.findMany({ select: { id: true, name: true, group: true, sortOrder: true } }),
    prisma.$queryRaw<{ month: SqlNumber; categoryId: number; amount: SqlNumber }[]>`
      SELECT EXTRACT(MONTH FROM "date") AS "month", "categoryId", SUM("amount") AS "amount"
      FROM "Expense" WHERE "date" >= ${from} AND "date" < ${to} GROUP BY 1, 2`,
    prisma.$queryRaw<{ month: SqlNumber; amount: SqlNumber }[]>`
      SELECT EXTRACT(MONTH FROM "date") AS "month", SUM("totalPrice") AS "amount"
      FROM "MaterialMovement"
      WHERE "type" = 'BELI' AND "totalPrice" IS NOT NULL AND "date" >= ${from} AND "date" < ${to}
      GROUP BY 1`,
    prisma.$queryRaw<{ month: SqlNumber; type: "MASUK" | "KELUAR"; amount: SqlNumber }[]>`
      SELECT EXTRACT(MONTH FROM "date") AS "month", "type", SUM("amount") AS "amount"
      FROM "CashTransaction"
      WHERE "type" IN ('MASUK', 'KELUAR') AND "label" <> ${ADJUSTMENT} AND "date" >= ${from} AND "date" < ${to}
      GROUP BY 1, 2`,
    prisma.materialMovement.findMany({
      where: { date: { lte: to } },
      select: { id: true, materialId: true, type: true, date: true, qty: true, totalPrice: true, brand: true, supplier: true, note: true },
    }),
    loadHppData(),
    loadStockLedger(first(year + 1, 1)),
  ]);

  // Valuations at each month boundary.
  const byMaterial = new Map<number, Movement[]>();
  for (const m of movements) byMaterial.set(m.materialId, [...(byMaterial.get(m.materialId) ?? []), toMovement(m)]);
  const materialLists = [...byMaterial.values()];
  const hpp = hppTable(hppData);
  // Start of each month, then the start of the month after the last one.
  const boundaries = months.length
    ? [...months.map((m) => first(year, m)), monthRange(shiftMonth({ year, month: months[months.length - 1] }, 1)).first]
    : [];
  const material = new Map(boundaries.map((d) => [d, materialValueAt(materialLists, d)]));
  const goods = new Map(boundaries.map((d) => [d, stockValue(ledger.moves, ledger.sales, d, (k) => hpp.get(k))]));

  const sortedCats = [...categories].sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);
  const lines = (month: number, group: "USAHA" | "RUMAH"): CostLine[] =>
    sortedCats
      .filter((c) => c.group === group)
      .map((c) => ({
        label: c.name,
        amount: spent.filter((s) => Number(s.month) === month && s.categoryId === c.id).reduce((t, s) => t + Number(s.amount), 0),
      }));

  const results: MonthResult[] = months.map((m, i) =>
    monthResult({
      month: m,
      sales: reports.filter((r) => r.periodMonth === m).reduce((s, r) => s + r.totalAmount, 0),
      business: [
        { label: "Belanja bahan (stok)", amount: purchases.filter((p) => Number(p.month) === m).reduce((s, p) => s + Number(p.amount), 0) },
        ...lines(m, "USAHA"),
      ],
      household: lines(m, "RUMAH"),
      otherIn: txs.filter((t) => Number(t.month) === m && t.type === "MASUK").reduce((s, t) => s + Number(t.amount), 0),
      otherOut: txs.filter((t) => Number(t.month) === m && t.type === "KELUAR").reduce((s, t) => s + Number(t.amount), 0),
      materialOpen: material.get(boundaries[i])!.value,
      materialClose: material.get(boundaries[i + 1])!.value,
      goodsOpen: Math.round(goods.get(boundaries[i])!.value),
      goodsClose: Math.round(goods.get(boundaries[i + 1])!.value),
    }),
  );

  const lastBoundary = boundaries[boundaries.length - 1];
  return {
    results,
    unvalued: (lastBoundary && material.get(lastBoundary)?.unvalued) || 0,
    goodsUnvalued: (lastBoundary && goods.get(lastBoundary)?.unvalued) || 0,
  };
}
