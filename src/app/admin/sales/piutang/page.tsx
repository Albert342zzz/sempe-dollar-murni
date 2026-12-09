import { prisma } from "@/lib/prisma";
import { asDate } from "@/lib/sales-entries";
import { paidSum } from "@/lib/sales-ledger";
import { ALLOW_FUTURE_ENTRY, currentYearMonth } from "@/lib/sales-month";
import SalesTabs from "@/components/Admin/SalesTabs";
import DebtManager, { type DebtItem, type OpeningRow } from "@/components/Admin/DebtManager";
import { AccountsProvider } from "@/components/Admin/AccountPicker";
import { accountOptions } from "@/lib/accounts-data";

export const dynamic = "force-dynamic";

const iso = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

export default async function DebtsPage({ searchParams }: { searchParams: Promise<{ y?: string }> }) {
  const thisYear = currentYearMonth().year;
  const years = ALLOW_FUTURE_ENTRY ? [thisYear + 1, thisYear, thisYear - 1] : [thisYear, thisYear - 1];
  const asked = Number((await searchParams).y);
  // The book year being set up; next year while testing ahead of time.
  const year = years.includes(asked) ? asked : years[0];

  const [accounts, owing, openings, customers, materials, opnamed, sheet] = await Promise.all([
    accountOptions(),
    prisma.salesReceipt.findMany({
      where: { debt: { gt: 0 } },
      include: {
        payments: { orderBy: [{ date: "asc" }, { id: "asc" }] },
        report: { select: { periodYear: true, periodMonth: true } },
        customerRef: { select: { name: true } },
      },
    }),
    prisma.salesOpeningDebt.findMany({
      include: { customer: { select: { name: true } }, payments: { orderBy: [{ date: "asc" }, { id: "asc" }] } },
      orderBy: { id: "asc" },
    }),
    prisma.salesCustomer.findMany({ select: { name: true }, orderBy: { name: "asc" }, take: 1000 }),
    prisma.material.count({ where: { archived: false } }),
    // Opening stock = a count (opname) on the last day of last year or the first day of this one.
    prisma.materialMovement.findMany({
      where: {
        type: "OPNAME",
        date: { gte: asDate(`${year - 1}-12-31`), lte: asDate(`${year}-01-01`) },
        material: { archived: false },
      },
      select: { materialId: true },
      distinct: ["materialId"],
    }),
    prisma.salesSpreadsheet.findUnique({ where: { year }, select: { year: true } }),
  ]);

  const payments = (list: { id: number; date: Date; amount: number; method: string; note: string }[]) =>
    list.map((p) => ({ id: p.id, date: iso(p.date)!, amount: p.amount, method: p.method, note: p.note }));

  const items: DebtItem[] = [
    ...owing.map((r) => ({
      kind: "receipt" as const,
      id: r.id,
      code: r.code,
      date: iso(r.date),
      customer: r.customerRef?.name ?? r.customer,
      debt: r.debt,
      note: r.note,
      payments: payments(r.payments),
      year: r.report.periodYear,
      month: r.report.periodMonth,
    })),
    ...openings.map((o) => ({
      kind: "opening" as const,
      id: o.id,
      code: `SA-${o.id}`,
      date: iso(o.date),
      customer: o.customer.name,
      debt: o.amount,
      note: o.note,
      payments: payments(o.payments),
      year: o.year,
      month: null,
    })),
  ].filter((d) => d.debt > paidSum(d.payments));

  const openingRows: OpeningRow[] = openings
    .filter((o) => o.year === year)
    .map((o) => ({
      id: o.id,
      customer: o.customer.name,
      date: iso(o.date),
      amount: o.amount,
      paid: paidSum(o.payments),
      note: o.note,
    }));

  // Receipts from before the year that are still owed carry over by themselves.
  const carried = items.filter((d) => d.kind === "receipt" && d.year < year);

  return (
    <div className="p-4 sm:p-6 md:p-8">
      <div className="mb-4">
        <h1 className="text-2xl font-semibold text-ink">Piutang</h1>
        <p className="text-sm text-ink/60">
          Semua nota yang belum lunas dari bulan mana pun, plus saldo awal piutang saat buku tahun baru dimulai.
        </p>
      </div>
      <SalesTabs />
      <AccountsProvider accounts={accounts}>
      <DebtManager
        items={items}
        year={year}
        years={years}
        openings={openingRows}
        customers={customers.map((c) => c.name)}
        checklist={{
          carriedCount: carried.length,
          carriedAmount: carried.reduce((s, d) => s + d.debt - paidSum(d.payments), 0),
          materials,
          opnamed: opnamed.length,
          sheetLinked: !!sheet,
        }}
      />
      </AccountsProvider>
    </div>
  );
}
