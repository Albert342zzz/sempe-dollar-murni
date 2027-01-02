// Loading the cost history for the yearly HPP chart (server only).

import { prisma } from "@/lib/prisma";
import { costHistory, type CostHistory, type CostMonth, type MaterialPriceRow, type ProductCostRow } from "@/lib/archive/costs";
import { ymKey } from "@/lib/archive/types";
import { byLast, ingredientsCost, netKg } from "@/lib/hpp";
import { replayMovements, toMovement } from "@/lib/materials";

const monthOf = (d: Date) => d.toISOString().slice(0, 7);

export async function loadCostHistory(): Promise<CostHistory> {
  const rows = await prisma.archiveCost.findMany({ orderBy: [{ year: "asc" }, { month: "asc" }] });
  if (rows.length === 0) return { products: [], materials: [] };
  const archive: CostMonth[] = rows.map((r) => ({
    year: r.year,
    month: r.month,
    products: r.products as unknown as ProductCostRow[],
    materials: r.materials as unknown as MaterialPriceRow[],
  }));
  return costHistory(archive, await webMonths(archive));
}

// The web's own numbers for the products and materials of the archive.
async function webMonths(archive: CostMonth[]): Promise<CostMonth[]> {
  const sizeLabels = [...new Set(archive.flatMap((m) => m.products.map((p) => p.size)))];
  const units = new Map(archive.flatMap((m) => m.materials.map((p) => [p.name, p.unit] as const)));
  const [runs, sizes, sales, reports, buys] = await Promise.all([
    prisma.production.groupBy({
      by: ["date", "flavorName"],
      where: { costComplete: true, outputKg: { gt: 0 } },
      _sum: { materialCost: true, otherCost: true, outputKg: true },
    }),
    prisma.size.findMany({
      where: { label: { in: sizeLabels } },
      include: { packaging: { include: { material: { include: { movements: true } } } } },
    }),
    prisma.salesRecord.groupBy({ by: ["reportId", "flavor", "size"], where: { size: { in: sizeLabels }, qty: { gt: 0 } }, _sum: { amount: true, qty: true } }),
    prisma.salesReport.findMany({ select: { id: true, periodYear: true, periodMonth: true } }),
    prisma.materialMovement.findMany({
      where: { type: "BELI", totalPrice: { gt: 0 }, qty: { gt: 0 }, material: { name: { in: [...units.keys()] } } },
      select: { date: true, qty: true, totalPrice: true, material: { select: { name: true, unit: true } } },
    }),
  ]);

  const months = new Map<string, CostMonth>();
  const monthAt = (key: string) => {
    const m = months.get(key) ?? { year: Number(key.slice(0, 4)), month: Number(key.slice(5)), products: [], materials: [] };
    months.set(key, m);
    return m;
  };

  // Average price really sold for, per month.
  const period = new Map(reports.map((r) => [r.id, ymKey(r.periodYear, r.periodMonth)]));
  const sold = new Map<string, { amount: number; qty: number }>();
  for (const s of sales) {
    const key = `${period.get(s.reportId)}|${s.flavor}|${s.size}`;
    const t = sold.get(key) ?? { amount: 0, qty: 0 };
    sold.set(key, { amount: t.amount + (s._sum.amount ?? 0), qty: t.qty + (s._sum.qty ?? 0) });
  }

  // What the month's production cost per kg, times the size's weight, plus its
  // packaging at the latest purchase price (a run's cost is without it).
  const packed = sizes.flatMap((s) => {
    const kg = netKg(s);
    const materials = new Map(
      s.packaging.map(({ material: m }) => [m.id, { ...m, minStock: Number(m.minStock), pieceGrams: m.pieceGrams === null ? null : Number(m.pieceGrams), ...replayMovements(m.movements.map(toMovement)) }]),
    );
    const pack = ingredientsCost(s.packaging.map((p) => ({ materialId: p.materialId, qty: Number(p.qty), unit: p.unit })), materials, byLast);
    return kg === null || s.packaging.length === 0 || pack.missing.length > 0 ? [] : [{ label: s.label, kg, packaging: pack.cost }];
  });
  const made = new Map<string, { cost: number; kg: number }>();
  for (const r of runs) {
    const key = `${monthOf(r.date)}|${r.flavorName}`;
    const t = made.get(key) ?? { cost: 0, kg: 0 };
    made.set(key, { cost: t.cost + (r._sum.materialCost ?? 0) + (r._sum.otherCost ?? 0), kg: t.kg + Number(r._sum.outputKg ?? 0) });
  }
  for (const [key, { cost, kg }] of made) {
    const month = key.slice(0, 7);
    const flavor = key.slice(8);
    for (const s of packed) {
      const price = sold.get(`${key}|${s.label}`);
      monthAt(month).products.push({
        flavor,
        size: s.label,
        hpp: Math.round((cost / kg) * s.kg + s.packaging),
        price: price && price.amount > 0 ? Math.round(price.amount / price.qty) : undefined,
      });
    }
  }

  const bought = new Map<string, { paid: number; qty: number }>();
  for (const b of buys) {
    if (units.get(b.material.name) !== b.material.unit) continue;
    const key = `${monthOf(b.date)}|${b.material.name}`;
    const t = bought.get(key) ?? { paid: 0, qty: 0 };
    bought.set(key, { paid: t.paid + (b.totalPrice ?? 0), qty: t.qty + Number(b.qty) });
  }
  for (const [key, { paid, qty }] of bought) {
    const name = key.slice(8);
    monthAt(key.slice(0, 7)).materials.push({ name, unit: units.get(name)!, price: Math.round(paid / qty) });
  }

  return [...months.values()];
}
