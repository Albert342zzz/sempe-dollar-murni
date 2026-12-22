// Loads one receipt as InvoiceData, with the shop's other unpaid receipts and
// opening balances (the same rule as the Piutang page: debt minus payments).

import { prisma } from "@/lib/prisma";
import { paidSum } from "@/lib/sales-ledger";
import { todayWib } from "@/lib/materials";
import type { InvoiceData, OtherDebt } from "@/lib/invoice";

const iso = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

export async function loadInvoice(id: number): Promise<InvoiceData | null> {
  const r = await prisma.salesReceipt.findUnique({
    where: { id },
    include: {
      records: { orderBy: { id: "asc" } },
      payments: { select: { amount: true } },
      customerRef: { select: { name: true, contact: true } },
    },
  });
  if (!r) return null;

  let otherDebts: OtherDebt[] = [];
  if (r.customerId) {
    const [receipts, openings] = await Promise.all([
      prisma.salesReceipt.findMany({
        where: { customerId: r.customerId, id: { not: r.id }, debt: { gt: 0 } },
        select: { code: true, date: true, debt: true, payments: { select: { amount: true } } },
        orderBy: [{ date: "asc" }, { id: "asc" }],
      }),
      prisma.salesOpeningDebt.findMany({
        where: { customerId: r.customerId },
        select: { date: true, amount: true, payments: { select: { amount: true } } },
        orderBy: { id: "asc" },
      }),
    ]);
    otherDebts = [
      ...openings.map((o) => ({ label: "Saldo awal piutang", date: iso(o.date), remaining: o.amount - paidSum(o.payments) })),
      ...receipts.map((x) => ({ label: `Nota ${x.code || "tanpa nomor"}`, date: iso(x.date), remaining: x.debt - paidSum(x.payments) })),
    ].filter((o) => o.remaining > 0);
  }

  return {
    code: r.code,
    date: iso(r.date),
    customer: r.customerRef?.name ?? r.customer,
    customerContact: r.customerRef?.contact.trim() ?? "",
    lines: r.records.map((l) => ({ name: l.flavor, size: l.size, qty: l.qty, unitPrice: l.unitPrice, amount: l.amount })),
    debt: r.debt,
    paidLater: paidSum(r.payments),
    note: r.note,
    otherDebts,
    asOf: todayWib(),
  };
}
