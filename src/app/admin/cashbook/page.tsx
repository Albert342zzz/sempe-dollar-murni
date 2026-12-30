import { prisma } from "@/lib/prisma";
import { type SqlNumber } from "@/lib/database-provider";
import { todayWib } from "@/lib/materials";
import {
  ALLOW_FUTURE_ENTRY,
  currentYearMonth,
  isFutureMonth,
  isValidYearMonth,
  maxEntryDate,
} from "@/lib/sales-month";
import {
  MATERIAL_KEY,
  sortCategories,
  suggestions,
  type CashCategory,
  type CashEntry,
  type RecapCell,
} from "@/lib/cashbook";
import CashBook from "@/components/Admin/CashBook";

export const dynamic = "force-dynamic";

const iso = (d: Date) => d.toISOString().slice(0, 10);

export default async function CashBookPage({
  searchParams,
}: {
  searchParams: Promise<{ m?: string }>;
}) {
  const asked = /^(\d{4})-(\d{2})$/.exec((await searchParams).m ?? "");
  const requested = asked
    ? { year: +asked[1], month: +asked[2] }
    : currentYearMonth();
  const ym =
    !isValidYearMonth(requested.year, requested.month) ||
    (!ALLOW_FUTURE_ENTRY && isFutureMonth(requested))
      ? currentYearMonth()
      : requested;

  const from = new Date(Date.UTC(ym.year, ym.month - 1, 1));
  const to = new Date(Date.UTC(ym.year, ym.month, 1));
  const yearFrom = new Date(Date.UTC(ym.year, 0, 1));
  const yearTo = new Date(Date.UTC(ym.year + 1, 0, 1));

  const [categoryRows, expenses, purchases, reports, recent, materials, cells, stockCells, yearSales] =
    await Promise.all([
      prisma.expenseCategory.findMany(),
      prisma.expense.findMany({
        where: { date: { gte: from, lt: to } },
        orderBy: [{ date: "asc" }, { id: "asc" }],
      }),
      prisma.materialMovement.findMany({
        where: { type: "BELI", totalPrice: { not: null }, date: { gte: from, lt: to } },
        include: { material: { select: { name: true, unit: true } } },
        orderBy: [{ date: "asc" }, { id: "asc" }],
      }),
      prisma.salesReport.findMany({
        where: { periodYear: ym.year, periodMonth: ym.month },
        select: { totalAmount: true },
      }),
      prisma.expense.findMany({
        orderBy: [{ date: "desc" }, { id: "desc" }],
        take: 2000,
        select: { name: true, categoryId: true, unitPrice: true, amount: true },
      }),
      prisma.material.findMany({
        where: { archived: false },
        orderBy: { name: "asc" },
        select: { id: true, name: true, unit: true },
      }),
      prisma.$queryRaw<{ month: SqlNumber; categoryId: number; amount: SqlNumber }[]>`
        SELECT EXTRACT(MONTH FROM "date") AS month, "categoryId", SUM("amount") AS amount
        FROM "Expense"
        WHERE "date" >= ${yearFrom} AND "date" < ${yearTo}
        GROUP BY 1, 2 ORDER BY 1, 2`,
      prisma.$queryRaw<{ month: SqlNumber; amount: SqlNumber }[]>`
        SELECT EXTRACT(MONTH FROM "date") AS month, SUM("totalPrice") AS amount
        FROM "MaterialMovement"
        WHERE "type" = 'BELI' AND "totalPrice" IS NOT NULL
          AND "date" >= ${yearFrom} AND "date" < ${yearTo}
        GROUP BY 1 ORDER BY 1`,
      prisma.salesReport.findMany({
        where: { periodYear: ym.year },
        select: { periodMonth: true, totalAmount: true },
      }),
    ]);

  const categories: CashCategory[] = sortCategories(categoryRows);
  const materialCategory = categories.find((c) => c.key === MATERIAL_KEY);

  const entries: CashEntry[] = [
    ...expenses.map((e) => ({
      id: e.id,
      source: "expense" as const,
      date: iso(e.date),
      categoryId: e.categoryId,
      name: e.name,
      qty: e.qty === null ? null : Number(e.qty),
      unit: "",
      unitPrice: e.unitPrice,
      amount: e.amount,
      note: e.note,
      materialId: null,
    })),
    ...(materialCategory
      ? purchases.map((p) => {
          const qty = Number(p.qty);
          return {
            id: p.id,
            source: "stock" as const,
            date: iso(p.date),
            categoryId: materialCategory.id,
            name: p.brand ? `${p.material.name} (${p.brand})` : p.material.name,
            qty,
            unit: p.material.unit,
            unitPrice: qty > 0 ? Math.round((p.totalPrice ?? 0) / qty) : null,
            amount: p.totalPrice ?? 0,
            note: [p.supplier, p.note].filter(Boolean).join(" · "),
            materialId: p.materialId,
          };
        })
      : []),
  ];

  const recap: RecapCell[] = [
    ...cells.map((c) => ({ month: Number(c.month), categoryId: c.categoryId, amount: Number(c.amount) })),
    ...(materialCategory
      ? stockCells.map((c) => ({ month: Number(c.month), categoryId: materialCategory.id, amount: Number(c.amount) }))
      : []),
  ];

  return (
    <CashBook
      ym={ym}
      today={todayWib()}
      maxDate={maxEntryDate()}
      categories={categories}
      entries={entries}
      sales={reports.reduce((s, r) => s + r.totalAmount, 0)}
      recap={recap}
      yearSales={yearSales.map((r) => ({ month: r.periodMonth, amount: r.totalAmount }))}
      suggestions={suggestions(recent)}
      materials={materials}
    />
  );
}
