import { prisma } from "@/lib/prisma";
import { formatRupiah } from "@/lib/flavors";
import {
  materialStatus,
  replayMovements,
  toMovement,
  todayWib,
} from "@/lib/materials";
import MaterialList, { type MaterialRow } from "@/components/Admin/MaterialList";
import StatCard, { StatGrid } from "@/components/Admin/StatCard";
import AdminPage from "@/components/Admin/ui/AdminPage";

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
      pieceGrams: m.pieceGrams === null ? null : Number(m.pieceGrams),
      stock,
      avgPrice,
      status: materialStatus(stock, minStock),
      lastBrand: purchases.find((p) => p.brand)?.brand ?? null,
      lastPurchase: purchases[0]?.date ?? null,
      hasHistory: m.movements.length > 0,
    });
  }

  const active = rows.filter((r) => !r.archived);
  const value = active.reduce((s, r) => s + Math.max(0, r.stock) * (r.avgPrice ?? 0), 0);
  const unpriced = active.filter((r) => r.stock > 0 && r.avgPrice === null).length;
  const toBuy = active.filter((r) => r.status !== "AMAN").length;

  return (
    <AdminPage
      title="Bahan Baku"
      description={<>Pantau sisa stok, harga, dan pembelian bahan serta kemasan.</>}
      short="Sisa bahan dan kemasan di gudang."
    >
      <StatGrid className="mb-6 md:grid-cols-2 xl:grid-cols-4">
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
      </StatGrid>

      <MaterialList rows={rows} today={today} />
    </AdminPage>
  );
}
