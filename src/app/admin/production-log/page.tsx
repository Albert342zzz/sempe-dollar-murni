import { prisma } from "@/lib/prisma";
import { packOf, replayMovements, toMovement, todayWib } from "@/lib/materials";
import ProductionLog, { type ProductionRow, type RecipeOption } from "@/components/Admin/ProductionLog";
import type { StockMaterial } from "@/lib/production";
import { loadLeftovers } from "@/lib/packing-data";
import { loadSharedCosts } from "@/lib/hpp-data";
import AdminPage from "@/components/Admin/ui/AdminPage";
import MonthNav from "@/components/Admin/MonthNav";

export const dynamic = "force-dynamic";

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

// A material can be in the recipe and in the packaging: one line for both.
function sumByMaterial(movements: { materialId: number; qty: { toString(): string } }[]) {
  const sum = new Map<number, number>();
  for (const mv of movements) sum.set(mv.materialId, Math.round(((sum.get(mv.materialId) ?? 0) + Number(mv.qty)) * 1000) / 1000);
  return [...sum].map(([materialId, qty]) => ({ materialId, qty }));
}

export default async function ProductionLogPage({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  const today = todayWib();
  const asked = (await searchParams).m ?? "";
  const month = MONTH_RE.test(asked) && asked <= today.slice(0, 7) ? asked : today.slice(0, 7);
  const [y, m] = month.split("-").map(Number);
  const from = new Date(Date.UTC(y, m - 1, 1));
  const to = new Date(Date.UTC(y, m, 1));

  const [flavors, recipes, materials, sizes, leftovers, sharedCosts, runs] = await Promise.all([
    prisma.flavor.findMany({ select: { id: true, name: true }, orderBy: { createdAt: "asc" } }),
    prisma.recipe.findMany({ include: { items: { orderBy: { id: "asc" } } } }),
    prisma.material.findMany({ include: { movements: true }, orderBy: { name: "asc" } }),
    prisma.size.findMany({ select: { id: true, label: true, netGrams: true, packaging: { orderBy: { id: "asc" } } }, orderBy: [{ price: "asc" }, { id: "asc" }] }),
    loadLeftovers(today),
    loadSharedCosts(),
    prisma.production.findMany({
      where: { date: { gte: from, lt: to } },
      include: {
        movements: { select: { materialId: true, qty: true } },
        packed: { select: { sizeId: true, qty: true }, orderBy: { id: "asc" } },
        leftovers: { select: { qtyKg: true } },
      },
      orderBy: [{ date: "desc" }, { id: "desc" }],
    }),
  ]);

  const plain = (i: { materialId: number; qty: { toString(): string }; unit: string }) => ({ materialId: i.materialId, qty: Number(i.qty), unit: i.unit });
  const stock: StockMaterial[] = materials.map((mat) => {
    const { stock, avgPrice, countedSince } = replayMovements(mat.movements.map(toMovement));
    return {
      id: mat.id,
      name: mat.name,
      unit: mat.unit,
      stock,
      avgPrice,
      countedSince,
      pieceGrams: mat.pieceGrams === null ? null : Number(mat.pieceGrams),
      pack: packOf({ packName: mat.packName, packSize: mat.packSize === null ? null : Number(mat.packSize) }),
    };
  });

  const recipeByFlavor = new Map(recipes.map((r) => [r.flavorId, r]));
  const options: RecipeOption[] = flavors.map((f) => {
    const r = recipeByFlavor.get(f.id);
    return {
      flavorId: f.id,
      name: f.name,
      ownCost: r?.otherCost ?? 0,
      items: r ? r.items.map(plain) : [],
    };
  });

  const rows: ProductionRow[] = runs.map((p) => ({
    id: p.id,
    date: p.date.toISOString().slice(0, 10),
    flavorId: p.flavorId,
    flavorName: p.flavorName,
    batches: Number(p.batches),
    outputKg: Number(p.outputKg),
    materialCost: p.materialCost,
    costComplete: p.costComplete,
    otherCost: p.otherCost,
    note: p.note,
    packed: p.packed,
    leftoverKg: p.leftovers.reduce((s, l) => s + Math.max(0, Number(l.qtyKg)), 0),
    leftoverUsedKg: p.leftovers.reduce((s, l) => s + Math.max(0, -Number(l.qtyKg)), 0),
    used: sumByMaterial(p.movements),
  }));

  return (
    <AdminPage
      title="Catat Produksi"
      description={<>Catat berapa resep yang dibuat, jadi berapa kemasan, dan berapa sisanya. Kemasan langsung masuk Stok Barang Jadi; bahan dipotong sesuai resep, plastik dan kardus sesuai jumlah kemasan.</>}
      short="Isi hasilnya sesuai yang dihitung."
      nav={<MonthNav basePath="/admin/production-log" ym={{ year: y, month: m }} allowFuture={false} />}
    >
      <ProductionLog key={month} month={month} today={today} recipes={options} materials={stock} sizes={sizes.map(({ id, label, netGrams }) => ({ id, label, netGrams }))} packaging={sizes.map((s) => ({ sizeId: s.id, items: s.packaging.map(plain) }))} leftovers={leftovers} sharedCosts={sharedCosts} runs={rows} />
    </AdminPage>
  );
}
