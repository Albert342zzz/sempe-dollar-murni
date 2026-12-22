import { prisma } from "@/lib/prisma";
import { currentYearMonth, defaultEntryDate, maxEntryDate, monthRange, shiftMonth } from "@/lib/sales-month";
import { loadHppData } from "@/lib/hpp-data";
import { hppTable } from "@/lib/hpp";
import { periodStock } from "@/lib/product-stock";
import { loadStockLedger } from "@/lib/product-stock-data";
import StockBoard, { type StockLine, type StockHistory } from "@/components/Admin/StockBoard";
import MonthNav, { parseMonthParam, ymParam } from "@/components/Admin/MonthNav";

export const dynamic = "force-dynamic";

export default async function StockPage({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  const ym = parseMonthParam((await searchParams).m, currentYearMonth());
  const first = monthRange(ym).first;
  const next = monthRange(shiftMonth(ym, 1)).first;

  const [hppData, ledger, history] = await Promise.all([
    loadHppData(),
    loadStockLedger(next),
    prisma.productMovement.findMany({
      where: { date: { gte: new Date(`${first}T00:00:00Z`), lt: new Date(`${next}T00:00:00Z`) } },
      select: { id: true, date: true, type: true, qty: true, note: true, flavor: { select: { name: true } }, size: { select: { label: true } } },
      orderBy: [{ date: "desc" }, { id: "desc" }],
    }),
  ]);

  const hpp = hppTable(hppData);
  const price = new Map(hppData.prices.map((p) => [`${p.flavorId}|${p.sizeId}`, p.price]));
  const rows = periodStock(ledger.moves, ledger.sales, first, next);

  // Every product that is tracked or on the price list.
  const lines: StockLine[] = hppData.flavors.flatMap((f) =>
    hppData.sizes.flatMap((s) => {
      const key = `${f.id}|${s.id}`;
      const row = rows.get(key);
      if (!row && !price.has(key)) return [];
      return [{ key, flavorId: f.id, sizeId: s.id, name: `${f.name} ${s.label}`, price: price.get(key) ?? 0, hpp: hpp.get(key) ?? null, row: row ?? null }];
    }),
  );

  const historyRows: StockHistory[] = history.map((h) => ({
    id: h.id,
    date: h.date.toISOString().slice(0, 10),
    type: h.type,
    qty: h.qty,
    note: h.note,
    name: `${h.flavor.name} ${h.size.label}`,
  }));

  return (
    <div className="p-4 sm:p-6 md:p-8">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-ink">Stok Barang Jadi</h1>
          <p className="text-sm text-ink/60">
            Stok = opname + barang masuk − rusak − terjual. Penjualan diambil otomatis dari nota.
          </p>
        </div>
        <MonthNav basePath="/admin/stock" ym={ym} />
      </div>
      <StockBoard
        key={ymParam(ym)}
        flavors={hppData.flavors}
        sizes={hppData.sizes}
        lines={lines}
        history={historyRows}
        defaultDate={defaultEntryDate(ym)}
        maxDate={maxEntryDate()}
        year={ym.year}
      />
    </div>
  );
}
