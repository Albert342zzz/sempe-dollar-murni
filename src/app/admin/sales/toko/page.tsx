import { prisma } from "@/lib/prisma";
import { paidSum } from "@/lib/sales-ledger";
import CustomerManager, { type CustomerRow, type PriceCatalog } from "@/components/Admin/CustomerManager";

export const dynamic = "force-dynamic";

export default async function CustomersPage() {
  const [customers, receipts, openings, unlinked, flavors, sizes, listPrices, special, tiers] = await Promise.all([
    prisma.salesCustomer.findMany({ orderBy: { name: "asc" } }),
    prisma.salesReceipt.findMany({
      where: { customerId: { not: null } },
      select: {
        customerId: true,
        date: true,
        debt: true,
        records: { select: { qty: true, amount: true } },
        payments: { select: { amount: true } },
      },
    }),
    prisma.salesOpeningDebt.findMany({ select: { customerId: true, amount: true, payments: { select: { amount: true } } } }),
    prisma.salesReceipt.count({ where: { customerId: null, customer: { not: "" } } }),
    prisma.flavor.findMany({ select: { id: true, name: true }, orderBy: { createdAt: "asc" } }),
    prisma.size.findMany({ select: { id: true, label: true }, orderBy: { price: "asc" } }),
    prisma.flavorPrice.findMany({ select: { flavorId: true, sizeId: true, price: true } }),
    prisma.customerPrice.findMany({ select: { customerId: true, flavorId: true, sizeId: true, price: true } }),
    prisma.priceTier.findMany({
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
      select: { id: true, name: true, prices: { select: { flavorId: true, sizeId: true, price: true } } },
    }),
  ]);

  const catalog: PriceCatalog = {
    flavors,
    sizes,
    list: Object.fromEntries(listPrices.map((p) => [`${p.flavorId}|${p.sizeId}`, p.price])),
    tiers: tiers.map((tier) => ({
      id: tier.id,
      name: tier.name,
      list: Object.fromEntries(tier.prices.map((p) => [`${p.flavorId}|${p.sizeId}`, p.price])),
    })),
  };
  const specialByShop: Record<number, Record<string, number>> = {};
  for (const p of special) (specialByShop[p.customerId] ??= {})[`${p.flavorId}|${p.sizeId}`] = p.price;

  const stats = new Map<number, Omit<CustomerRow, "id" | "name" | "contact" | "note" | "tierId">>();
  const of = (id: number) => {
    let s = stats.get(id);
    if (!s) stats.set(id, (s = { receipts: 0, qty: 0, amount: 0, owed: 0, openings: 0, lastDate: null }));
    return s;
  };
  for (const r of receipts) {
    const s = of(r.customerId!);
    s.receipts += 1;
    for (const l of r.records) {
      s.qty += l.qty;
      s.amount += l.amount;
    }
    s.owed += Math.max(0, r.debt - paidSum(r.payments));
    const d = r.date?.toISOString().slice(0, 10) ?? null;
    if (d && (!s.lastDate || d > s.lastDate)) s.lastDate = d;
  }
  for (const o of openings) {
    const s = of(o.customerId);
    s.openings += 1;
    s.owed += Math.max(0, o.amount - paidSum(o.payments));
  }

  const rows: CustomerRow[] = customers.map((c) => ({
    id: c.id,
    name: c.name,
    contact: c.contact,
    note: c.note,
    tierId: c.tierId,
    ...of(c.id),
  }));

  return (
    <div className="p-4 sm:p-6 md:p-8">
      <div className="mb-4">
        <h1 className="text-2xl font-semibold text-ink">Daftar Toko</h1>
        <p className="text-sm text-ink/60">
          Satu toko satu nama, supaya laporan per toko akurat. Toko baru masuk otomatis saat nota disimpan.
        </p>
      </div>
      <CustomerManager rows={rows} unlinked={unlinked} catalog={catalog} special={specialByShop} />
    </div>
  );
}
