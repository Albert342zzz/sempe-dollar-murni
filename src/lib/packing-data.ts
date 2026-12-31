import { prisma } from "@/lib/prisma";
import type { LeftoverRow } from "@/lib/packing";

const DAYS = 90;

// Every leftover row of the last months, and one row per flavor for all before.
export async function loadLeftovers(today: string): Promise<LeftoverRow[]> {
  const cut = new Date(Date.parse(`${today}T00:00:00Z`) - DAYS * 86_400_000);
  const [before, rows] = await Promise.all([
    prisma.leftoverMovement.groupBy({ by: ["flavorId"], where: { date: { lt: cut } }, _sum: { qtyKg: true }, orderBy: { flavorId: "asc" } }),
    prisma.leftoverMovement.findMany({ where: { date: { gte: cut } }, select: { flavorId: true, date: true, qtyKg: true, productionId: true }, orderBy: { id: "asc" } }),
  ]);
  return [
    ...before.map((b) => ({ flavorId: b.flavorId, date: "0000-01-01", qtyKg: Number(b._sum.qtyKg ?? 0), productionId: null })),
    ...rows.map((r) => ({ flavorId: r.flavorId, date: r.date.toISOString().slice(0, 10), qtyKg: Number(r.qtyKg), productionId: r.productionId })),
  ];
}

// The leftover per flavor now; only flavors that have one (or a wrong, negative one).
export async function leftoverNow(): Promise<Map<string, number>> {
  const rows = await prisma.leftoverMovement.groupBy({ by: ["flavorId"], _sum: { qtyKg: true }, orderBy: { flavorId: "asc" } });
  return new Map(rows.map((r) => [r.flavorId, Number(r._sum.qtyKg ?? 0)] as const).filter(([, kg]) => kg !== 0));
}
