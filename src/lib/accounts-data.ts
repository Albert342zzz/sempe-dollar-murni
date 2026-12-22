import { prisma } from "@/lib/prisma";
import type { AccountInfo, Flow } from "@/lib/accounts";

const iso = (d: Date) => d.toISOString().slice(0, 10);

export async function loadAccounts(): Promise<(AccountInfo & { kind: "KAS" | "BANK" | "EWALLET" | "LAINNYA"; archived: boolean; note: string })[]> {
  const rows = await prisma.cashAccount.findMany({ orderBy: [{ archived: "asc" }, { sortOrder: "asc" }, { id: "asc" }] });
  return rows.map((a) => ({
    id: a.id,
    name: a.name,
    kind: a.kind,
    openingBalance: a.openingBalance,
    openingDate: iso(a.openingDate),
    isDefault: a.isDefault,
    archived: a.archived,
    note: a.note,
  }));
}

// Every money flow on or after `since`. Receipts count what was paid at the
// sale (total − debt) on the receipt date (the 1st of the month if undated);
// old monthly uploads without receipts are left out.
export async function loadFlows(since: string): Promise<Flow[]> {
  const from = new Date(`${since}T00:00:00Z`);
  const [sales, payments, expenses, purchases, txs] = await Promise.all([
    prisma.$queryRaw<{ date: Date; customer: string; paid: bigint }[]>`
      SELECT COALESCE(rc."date", make_date(r."periodYear", r."periodMonth", 1)) AS "date",
             rc."customer", (SUM(s."amount") - rc."debt")::bigint AS "paid"
      FROM "SalesReceipt" rc
      JOIN "SalesReport" r ON r."id" = rc."reportId"
      JOIN "SalesRecord" s ON s."receiptId" = rc."id"
      WHERE COALESCE(rc."date", make_date(r."periodYear", r."periodMonth", 1)) >= ${from}
      GROUP BY rc."id", r."periodYear", r."periodMonth"`,
    prisma.salesPayment.findMany({
      where: { date: { gte: from } },
      select: {
        date: true,
        amount: true,
        accountId: true,
        receipt: { select: { customer: true } },
        openingDebt: { select: { customer: { select: { name: true } } } },
      },
    }),
    prisma.expense.findMany({
      where: { date: { gte: from } },
      select: { date: true, amount: true, accountId: true, name: true },
    }),
    prisma.materialMovement.findMany({
      where: { type: "BELI", totalPrice: { not: null }, date: { gte: from } },
      select: { date: true, totalPrice: true, accountId: true, material: { select: { name: true } } },
    }),
    prisma.cashTransaction.findMany({
      where: { date: { gte: from } },
      include: { account: { select: { name: true } }, toAccount: { select: { name: true } } },
    }),
  ]);

  const flows: Flow[] = [];
  for (const s of sales) {
    const paid = Number(s.paid);
    if (paid > 0) flows.push({ date: iso(s.date), accountId: null, amount: paid, source: "sale", label: s.customer || "Penjualan" });
  }
  for (const p of payments) {
    const who = p.receipt?.customer || p.openingDebt?.customer.name || "";
    flows.push({ date: iso(p.date), accountId: p.accountId, amount: p.amount, source: "payment", label: who ? `Pelunasan ${who}` : "Pelunasan piutang" });
  }
  for (const e of expenses) flows.push({ date: iso(e.date), accountId: e.accountId, amount: -e.amount, source: "expense", label: e.name });
  for (const m of purchases) {
    flows.push({ date: iso(m.date), accountId: m.accountId, amount: -(m.totalPrice ?? 0), source: "purchase", label: `Beli ${m.material.name}` });
  }
  for (const t of txs) {
    const date = iso(t.date);
    const label = t.label || (t.type === "MASUK" ? "Pemasukan lain" : t.type === "KELUAR" ? "Pengeluaran lain" : "Transfer");
    if (t.type === "MASUK") flows.push({ date, accountId: t.accountId, amount: t.amount, source: "in", label, txId: t.id });
    else if (t.type === "KELUAR") flows.push({ date, accountId: t.accountId, amount: -t.amount, source: "out", label, txId: t.id });
    else {
      flows.push({ date, accountId: t.accountId, amount: -t.amount, source: "transfer", label: `${label} ke ${t.toAccount?.name ?? "?"}`, txId: t.id });
      flows.push({ date, accountId: t.toAccountId, amount: t.amount, source: "transfer", label: `${label} dari ${t.account.name}`, txId: t.id });
    }
  }
  return flows;
}

// Active accounts for the "dari/ke akun" pickers.
export async function accountOptions() {
  return prisma.cashAccount.findMany({
    where: { archived: false },
    select: { id: true, name: true, isDefault: true },
    orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
  });
}
