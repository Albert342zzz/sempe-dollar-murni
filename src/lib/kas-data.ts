import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import type { SqlNumber } from "@/lib/database-provider";
import { dayNumber, dayOrMonthStart } from "@/lib/sales-month";
import type { Flow, KasOpening } from "@/lib/kas";

const iso = (d: Date) => d.toISOString().slice(0, 10);

// The one row that holds the opening balance. The tables could keep several
// accounts, but the app uses only the first; entries are not linked to one.
export const kasRow = (db: Pick<Prisma.TransactionClient, "cashAccount"> = prisma) =>
  db.cashAccount.findFirst({
    where: { archived: false },
    orderBy: [{ isDefault: "desc" }, { sortOrder: "asc" }, { id: "asc" }],
    select: { id: true, openingBalance: true, openingDate: true },
  });

export async function loadKasOpening(): Promise<KasOpening | null> {
  const row = await kasRow();
  return row && { balance: row.openingBalance, date: iso(row.openingDate) };
}

// Every money flow on or after `since`. Receipts count what was paid at the
// sale (total − debt) on the receipt date (the 1st of the month if undated).
// Monthly uploads without receipts say nothing about debts, so they count as
// fully paid, on the 1st of their month.
export async function loadFlows(since: string): Promise<Flow[]> {
  const from = new Date(`${since}T00:00:00Z`);
  const [sales, uploads, payments, expenses, purchases, txs] = await Promise.all([
    prisma.$queryRaw<{ date: Date | null; year: number; month: number; customer: string; paid: SqlNumber }[]>`
      SELECT rc."date", r."periodYear" AS "year", r."periodMonth" AS "month",
             rc."customer", SUM(s."amount") - rc."debt" AS "paid"
      FROM "SalesReceipt" rc
      JOIN "SalesReport" r ON r."id" = rc."reportId"
      JOIN "SalesRecord" s ON s."receiptId" = rc."id"
      WHERE rc."date" >= ${from}
         OR (rc."date" IS NULL AND r."periodYear" * 10000 + r."periodMonth" * 100 + 1 >= ${dayNumber(since)})
      GROUP BY rc."id", r."periodYear", r."periodMonth"
      ORDER BY rc."id"`,
    prisma.$queryRaw<{ year: number; month: number; paid: SqlNumber }[]>`
      SELECT r."periodYear" AS "year", r."periodMonth" AS "month", SUM(s."amount") AS "paid"
      FROM "SalesRecord" s
      JOIN "SalesReport" r ON r."id" = s."reportId"
      WHERE s."receiptId" IS NULL AND r."periodYear" * 10000 + r."periodMonth" * 100 + 1 >= ${dayNumber(since)}
      GROUP BY r."periodYear", r."periodMonth"
      ORDER BY 1, 2`,
    prisma.salesPayment.findMany({
      where: { date: { gte: from } },
      select: {
        date: true,
        amount: true,
        receipt: { select: { customer: true } },
        openingDebt: { select: { customer: { select: { name: true } } } },
      },
      orderBy: { id: "asc" },
    }),
    prisma.expense.findMany({
      where: { date: { gte: from } },
      select: { date: true, amount: true, name: true },
      orderBy: { id: "asc" },
    }),
    prisma.materialMovement.findMany({
      where: { type: "BELI", totalPrice: { not: null }, date: { gte: from } },
      select: { date: true, totalPrice: true, material: { select: { name: true } } },
      orderBy: { id: "asc" },
    }),
    prisma.cashTransaction.findMany({
      where: { type: { in: ["MASUK", "KELUAR"] }, date: { gte: from } },
      select: { id: true, date: true, type: true, amount: true, label: true },
      orderBy: { id: "asc" },
    }),
  ]);

  const flows: Flow[] = [];
  for (const s of sales) {
    const paid = Number(s.paid);
    if (paid > 0) flows.push({ date: dayOrMonthStart(s), amount: paid, source: "sale", label: s.customer || "Penjualan" });
  }
  for (const u of uploads) flows.push({ date: dayOrMonthStart(u), amount: Number(u.paid), source: "sale", label: "Penjualan sebulan (tanpa nota)" });
  for (const p of payments) {
    const who = p.receipt?.customer || p.openingDebt?.customer.name || "";
    flows.push({ date: iso(p.date), amount: p.amount, source: "payment", label: who ? `Pelunasan ${who}` : "Pelunasan piutang" });
  }
  for (const e of expenses) flows.push({ date: iso(e.date), amount: -e.amount, source: "expense", label: e.name });
  for (const m of purchases) {
    flows.push({ date: iso(m.date), amount: -(m.totalPrice ?? 0), source: "purchase", label: `Beli ${m.material.name}` });
  }
  for (const t of txs) {
    const isIn = t.type === "MASUK";
    flows.push({
      date: iso(t.date),
      amount: isIn ? t.amount : -t.amount,
      source: isIn ? "in" : "out",
      label: t.label || (isIn ? "Pemasukan lain" : "Pengeluaran lain"),
      txId: t.id,
    });
  }
  return flows;
}
