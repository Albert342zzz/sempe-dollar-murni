import { prisma } from "@/lib/prisma";
import { daysBefore, packOf, replayMovements, todayWib, toMovement } from "@/lib/materials";
import { sharedPerBatch, type HppData, type Ingredient, type SharedCost } from "@/lib/hpp";
import type { ProductionRun } from "@/lib/batch-profit";
import { MATERIAL_KEY } from "@/lib/cashbook";
import { GAS_KEY, GAS_NAME, bottlePrice, withGas, type GasPrice } from "@/lib/gas-cost";
import { WAGE_COST_DAYS, wageCost, withWages, type WageCost } from "@/lib/wage-cost";

export type { HppData };

const iso = (d: Date) => d.toISOString().slice(0, 10);

// Up to yesterday: today's attendance is marked before its production is.
async function loadWageCost(): Promise<WageCost | null> {
  const today = todayWib();
  const since = daysBefore(today, WAGE_COST_DAYS);
  const window = { gte: new Date(`${since}T00:00:00Z`), lt: new Date(`${today}T00:00:00Z`) };
  const [firstDay, firstRun, people, runs] = await Promise.all([
    prisma.attendance.aggregate({ where: { status: "MASUK" }, _min: { date: true } }),
    prisma.production.aggregate({ _min: { date: true } }),
    prisma.employee.findMany({
      select: {
        id: true,
        wages: { select: { startDate: true, amount: true } },
        attendance: { where: { status: "MASUK", date: window }, select: { date: true, wagePaid: true, wageExpenseId: true } },
      },
    }),
    prisma.production.findMany({ where: { date: window }, select: { date: true, batches: true } }),
  ]);
  if (!firstDay._min.date || !firstRun._min.date) return null;
  const from = [since, iso(firstDay._min.date), iso(firstRun._min.date)].sort().at(-1)!;
  return wageCost(
    people.map((p) => ({
      wages: p.wages.map((w) => ({ from: iso(w.startDate), amount: w.amount })),
      days: p.attendance.map((a) => ({ employeeId: p.id, date: iso(a.date), paid: a.wageExpenseId ? a.wagePaid : null })),
    })),
    runs.map((r) => ({ date: iso(r.date), batches: Number(r.batches) })),
    from,
    daysBefore(today, 1),
  );
}

// The latest purchase of gas that says how many bottles it was. Expense.name is
// compared exactly on MySQL, so the ways it was written before are listed.
export async function loadGasPrice(): Promise<GasPrice | null> {
  const e = await prisma.expense.findFirst({
    where: {
      category: { key: MATERIAL_KEY },
      name: { in: [GAS_NAME, GAS_NAME.toLowerCase(), GAS_NAME.toUpperCase()] },
      OR: [{ qty: { gt: 0 } }, { unitPrice: { gt: 0 } }],
    },
    orderBy: [{ date: "desc" }, { id: "desc" }],
    select: { date: true, qty: true, unitPrice: true, amount: true },
  });
  const price = e && bottlePrice({ qty: e.qty === null ? null : Number(e.qty), unitPrice: e.unitPrice, amount: e.amount });
  return e && price ? { price, date: iso(e.date) } : null;
}

// How many recipes one bottle of gas lasts; null until it is filled in.
export async function loadGasBatches(): Promise<number | null> {
  const row = await prisma.sharedCost.findUnique({ where: { key: GAS_KEY }, select: { batches: true } });
  return row && Number(row.batches);
}

// Electricity, … as typed, the gas at its latest price, and the wages from Absensi.
export async function loadSharedCosts(): Promise<SharedCost[]> {
  const [rows, gasPrice, gasBatches, wages] = await Promise.all([
    prisma.sharedCost.findMany({ where: { key: null }, orderBy: { id: "asc" } }),
    loadGasPrice(),
    loadGasBatches(),
    loadWageCost(),
  ]);
  const typed = rows.map((c) => ({ id: c.id, name: c.name, amount: c.amount, batches: Number(c.batches) }));
  return withWages(withGas(typed, gasPrice, gasBatches), wages);
}

const toIngredient = (i: {
  materialId: number;
  qty: { toString(): string };
  unit: string;
}): Ingredient => ({
  materialId: i.materialId,
  qty: Number(i.qty.toString()),
  unit: i.unit,
});

// Everything needed to compute HPP and shopping lists, as plain values.
export async function loadHppData(): Promise<HppData> {
  const [flavors, sizes, prices, materials, recipes, tiers, sharedCosts] = await Promise.all([
    prisma.flavor.findMany({
      orderBy: { createdAt: "asc" },
      select: { id: true, name: true },
    }),
    prisma.size.findMany({
      orderBy: [{ price: "asc" }, { id: "asc" }],
      include: { packaging: { orderBy: { id: "asc" } } },
    }),
    prisma.flavorPrice.findMany({
      select: { flavorId: true, sizeId: true, price: true },
    }),
    prisma.material.findMany({
      orderBy: { name: "asc" },
      include: { movements: true },
    }),
    prisma.recipe.findMany({ include: { items: { orderBy: { id: "asc" } } } }),
    prisma.priceTier.findMany({
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
      select: { id: true, name: true, prices: { select: { flavorId: true, sizeId: true, price: true } } },
    }),
    loadSharedCosts(),
  ]);
  const shared = sharedPerBatch(sharedCosts);

  return {
    flavors,
    sizes: sizes.map((s) => ({ id: s.id, label: s.label, netGrams: s.netGrams })),
    prices,
    tiers,
    materials: materials.map((m) => {
      const { stock, avgPrice, lastPrice, lastBuy, countedSince } = replayMovements(
        m.movements.map(toMovement)
      );
      return {
        id: m.id,
        name: m.name,
        unit: m.unit,
        category: m.category,
        archived: m.archived,
        avgPrice,
        lastPrice,
        lastBuy,
        stock,
        countedSince,
        minStock: Number(m.minStock),
        pieceGrams: m.pieceGrams === null ? null : Number(m.pieceGrams),
        pack: packOf({ packName: m.packName, packSize: m.packSize === null ? null : Number(m.packSize) }),
      };
    }),
    recipes: recipes.map((r) => ({
      flavorId: r.flavorId,
      yieldKg: Number(r.yieldKg),
      otherCost: Math.round(r.otherCost + shared),
      ownCost: r.otherCost,
      items: r.items.map(toIngredient),
    })),
    sharedCosts,
    packaging: sizes.map((s) => ({
      sizeId: s.id,
      items: s.packaging.map(toIngredient),
    })),
  };
}

// Locked-in cost and packages of each production run since `since` (YYYY-MM-DD).
export async function loadProductionCosts(since: string): Promise<ProductionRun[]> {
  const runs = await prisma.production.findMany({
    where: { date: { gte: new Date(`${since}T00:00:00Z`) } },
    orderBy: [{ date: "asc" }, { id: "asc" }],
    select: {
      date: true,
      flavorId: true,
      flavorName: true,
      outputKg: true,
      materialCost: true,
      otherCost: true,
      costComplete: true,
      batches: true,
      packed: { select: { sizeId: true, qty: true } },
    },
  });
  return runs.map((r) => ({
    date: r.date.toISOString().slice(0, 10),
    flavorId: r.flavorId,
    flavor: r.flavorName,
    outputKg: Number(r.outputKg),
    cost: r.materialCost + r.otherCost,
    complete: r.costComplete,
    batches: Number(r.batches),
    packed: r.packed,
  }));
}
