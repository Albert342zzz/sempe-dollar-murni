import { prisma } from "@/lib/prisma";
import { currentYearMonth, defaultEntryDate, maxEntryDate, monthRange, shiftMonth } from "@/lib/sales-month";
import { loadHppData } from "@/lib/hpp-data";
import { hppTable } from "@/lib/hpp";
import { periodStock } from "@/lib/product-stock";
import { loadStockLedger } from "@/lib/product-stock-data";
import { leftoverNow } from "@/lib/packing-data";
import { formatQty } from "@/lib/materials";
import { packedText } from "@/lib/packing";
import StockBoard, { type StockLine, type StockHistory } from "@/components/Admin/StockBoard";
import MonthNav, { parseMonthParam, ymParam } from "@/components/Admin/MonthNav";
import AdminPage from "@/components/Admin/ui/AdminPage";

export const dynamic = "force-dynamic";

const PACKED = { select: { type: true, qty: true, size: { select: { label: true } } }, orderBy: { id: "asc" } } as const;
const ENTRY_LABEL = { MASUK: "barang masuk", RUSAK: "rusak / dipakai", OPNAME: "stok opname", KEMAS_KELUAR: "dibuka", KEMAS_MASUK: "dikemas" };
const iso = (d: Date) => d.toISOString().slice(0, 10);

// "11 × 3kg, sisa 1,5 kg". `side`: which leftover rows belong to it, + kept or − used.
function contents(packed: { qty: number; size: { label: string } }[], leftovers: { qtyKg: unknown }[], side: 1 | -1): string {
  const kg = leftovers.reduce((s, l) => s + Math.max(0, side * Number(l.qtyKg)), 0);
  const packs = packedText(packed.map((p) => ({ label: p.size.label, qty: p.qty })));
  return [packs, kg > 0 ? `sisa ${formatQty(kg)} kg` : ""].filter(Boolean).join(", ") || "sisa lama dikemas";
}

export default async function StockPage({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  const ym = parseMonthParam((await searchParams).m, currentYearMonth());
  const first = monthRange(ym).first;
  const next = monthRange(shiftMonth(ym, 1)).first;

  const inMonth = { gte: new Date(`${first}T00:00:00Z`), lt: new Date(`${next}T00:00:00Z`) };
  const [hppData, ledger, leftover, entries, runs, repacks] = await Promise.all([
    loadHppData(),
    loadStockLedger(next),
    leftoverNow(),
    prisma.productMovement.findMany({
      where: { date: inMonth, productionId: null, repackId: null },
      select: { id: true, date: true, type: true, qty: true, note: true, flavor: { select: { name: true } }, size: { select: { label: true } } },
      orderBy: [{ date: "desc" }, { id: "desc" }],
    }),
    prisma.production.findMany({
      where: { date: inMonth, OR: [{ packed: { some: {} } }, { leftovers: { some: {} } }] },
      select: { id: true, date: true, flavorName: true, note: true, packed: PACKED, leftovers: { select: { qtyKg: true } } },
      orderBy: { id: "desc" },
    }),
    prisma.repack.findMany({
      where: { date: inMonth },
      select: { id: true, date: true, note: true, flavor: { select: { name: true } }, packed: PACKED, leftovers: { select: { qtyKg: true } } },
      orderBy: { id: "desc" },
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

  const history: StockHistory[] = [
    ...entries.map((h) => ({
      kind: "entry" as const,
      id: h.id,
      date: iso(h.date),
      name: `${h.flavor.name} ${h.size.label}`,
      text: `${ENTRY_LABEL[h.type]} ${h.qty.toLocaleString("id-ID")}`,
      note: h.note,
    })),
    ...runs.map((r) => ({ kind: "production" as const, id: r.id, date: iso(r.date), name: r.flavorName, text: `produksi ${contents(r.packed, r.leftovers, 1)}`, note: r.note })),
    ...repacks.map((r) => ({
      kind: "repack" as const,
      id: r.id,
      date: iso(r.date),
      name: r.flavor.name,
      text: `${contents(r.packed.filter((p) => p.type === "KEMAS_KELUAR"), r.leftovers, -1)} jadi ${contents(r.packed.filter((p) => p.type === "KEMAS_MASUK"), r.leftovers, 1)}`,
      note: r.note,
    })),
  ].sort((a, b) => b.date.localeCompare(a.date));

  const usedToPack = new Set(hppData.packaging.flatMap((p) => p.items.map((i) => i.materialId)));

  return (
    <AdminPage
      title="Stok Barang Jadi"
      description={<>Stok = hitungan opname + hasil produksi − rusak − terjual. Hasil produksi masuk dari Catat Produksi, penjualan dari nota.</>}
      short="Sisa sempe yang siap dijual."
      nav={<MonthNav basePath="/admin/stock" ym={ym} />}
    >
      <StockBoard
        key={ymParam(ym)}
        flavors={hppData.flavors}
        sizes={hppData.sizes}
        lines={lines}
        history={history}
        packaging={hppData.packaging}
        materials={hppData.materials
          .filter((m) => usedToPack.has(m.id))
          .map(({ id, name, unit, stock, avgPrice, pack, countedSince }) => ({ id, name, unit, stock, avgPrice, pack: pack ?? null, countedSince }))}
        leftover={Object.fromEntries(leftover)}
        defaultDate={defaultEntryDate(ym)}
        maxDate={maxEntryDate()}
        year={ym.year}
      />
    </AdminPage>
  );
}
