import { prisma } from "@/lib/prisma";
import { formatRupiah } from "@/lib/flavors";
import {
  materialStatus,
  replayMovements,
  toMovement,
  todayWib,
} from "@/lib/materials";
import MaterialList, { type MaterialRow } from "@/components/Admin/MaterialList";
import StatCard from "@/components/Admin/StatCard";

export const dynamic = "force-dynamic";

export default async function MaterialsPage() {
  const materials = await prisma.material.findMany({
    orderBy: { name: "asc" },
    include: { movements: true },
  });

  const today = todayWib();
  const month = today.slice(0, 7);
  let spent = 0;
  const rows: MaterialRow[] = [];

  for (const m of materials) {
    const { stock, avgPrice, history } = replayMovements(m.movements.map(toMovement));
    const purchases = history.filter((h) => h.type === "BELI").reverse();
    for (const p of purchases) {
      if (p.date.startsWith(month)) spent += p.totalPrice ?? 0;
    }
    const minStock = Number(m.minStock);
    rows.push({
      id: m.id,
      name: m.name,
      category: m.category,
      unit: m.unit,
      minStock,
      archived: m.archived,
      packName: m.packName,
      packSize: m.packSize === null ? null : Number(m.packSize),
      stock,
      avgPrice,
      status: materialStatus(stock, minStock),
      lastBrand: purchases.find((p) => p.brand)?.brand ?? null,
      lastPurchase: purchases[0]?.date ?? null,
      hasHistory: m.movements.length > 0,
    });
  }

  const active = rows.filter((r) => !r.archived);
  const value = active.reduce((s, r) => s + r.stock * (r.avgPrice ?? 0), 0);
  const unpriced = active.filter((r) => r.stock > 0 && r.avgPrice === null).length;
  const toBuy = active.filter((r) => r.status !== "AMAN").length;

  return (
    <div className="p-4 sm:p-6 md:p-8">
      <div className="mb-6">
        <h1 className="text-2xl font-semibold text-ink">Bahan Baku</h1>
        <p className="text-sm text-ink/60">
          Pantau sisa stok, harga, dan pembelian bahan serta kemasan.
        </p>
      </div>

      <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard label="Total Bahan" value={String(active.length)} />
        <StatCard
          label="Nilai Stok"
          value={formatRupiah(Math.round(value))}
          sub={unpriced > 0 ? `${unpriced} bahan belum punya harga` : undefined}
        />
        <StatCard
          label="Perlu Dibeli"
          value={`${toBuy} bahan`}
          sub="Stok menipis atau habis"
        />
        <StatCard label="Belanja Bulan Ini" value={formatRupiah(spent)} />
      </div>

      <MaterialList rows={rows} today={today} />
    </div>
  );
}
