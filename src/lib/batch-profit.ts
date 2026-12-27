// "Laba per resep": what one recipe earns. Pure calculations, no AI.
//
// Two answers, because the same recipe never comes out the same:
//   estimate  the whole recipe packed in one size, with the yield written in
//             the recipe. Per package it is exactly price - HPP.
//   real      what recorded runs were really packed into, sold at today's
//             price, less what those runs cost.

import { netKg, productCost, type HppData, type PriceOf, type ProductionCost } from "@/lib/hpp";

export type ProductionRun = ProductionCost & { batches: number; packed: { sizeId: number; qty: number }[] };

export type SizeProfit = { sizeId: number; packs: number; revenue: number; cost: number; profit: number };
export type RealProfit = { runs: number; kg: number; revenue: number; cost: number; profit: number }; // all per recipe, except `runs`
export type BatchProfit = {
  flavorId: string;
  hasRecipe: boolean;
  yieldKg: number | null;
  sizes: Map<number, SizeProfit>; // only sizes with a full HPP and a price
  estimate: number | null; // average over those sizes
  real: RealProfit | null;
};

export function batchProfits(data: HppData, runs: ProductionRun[], since: string, price: PriceOf): BatchProfit[] {
  const materials = new Map(data.materials.map((m) => [m.id, m]));
  const recipes = new Map(data.recipes.map((r) => [r.flavorId, r]));
  const packaging = new Map(data.packaging.map((p) => [p.sizeId, p.items]));
  const prices = new Map(data.prices.map((p) => [`${p.flavorId}|${p.sizeId}`, p.price]));

  return data.flavors.map((f) => {
    const recipe = recipes.get(f.id);
    const sizes = new Map<number, SizeProfit>();
    const packCost = new Map<number, number>();
    for (const s of data.sizes) {
      const kg = netKg(s);
      const cost = productCost(recipe, packaging.get(s.id) ?? [], kg, materials, price);
      const sell = prices.get(`${f.id}|${s.id}`) ?? 0;
      if (!recipe || !cost.ok || !kg || sell <= 0) continue;
      packCost.set(s.id, cost.packaging);
      const packs = recipe.yieldKg / kg;
      sizes.set(s.id, { sizeId: s.id, packs, revenue: packs * sell, cost: packs * cost.hpp, profit: packs * (sell - cost.hpp) });
    }

    // Runs that can be counted in full: known costs, and every package priced.
    const total = { runs: 0, batches: 0, kg: 0, revenue: 0, cost: 0 };
    for (const r of runs) {
      if (r.flavorId !== f.id || r.date < since || !r.complete || r.batches <= 0 || !r.packed.length || r.packed.some((p) => !sizes.has(p.sizeId))) continue;
      total.runs++;
      total.batches += r.batches;
      total.kg += r.outputKg;
      total.cost += r.cost;
      for (const p of r.packed) {
        total.revenue += p.qty * (prices.get(`${f.id}|${p.sizeId}`) ?? 0);
        total.cost += p.qty * packCost.get(p.sizeId)!;
      }
    }
    const per = (n: number) => n / total.batches;
    const list = [...sizes.values()];
    return {
      flavorId: f.id,
      hasRecipe: !!recipe,
      yieldKg: recipe?.yieldKg ?? null,
      sizes,
      estimate: list.length ? list.reduce((s, x) => s + x.profit, 0) / list.length : null,
      real: total.runs ? { runs: total.runs, kg: per(total.kg), revenue: per(total.revenue), cost: per(total.cost), profit: per(total.revenue - total.cost) } : null,
    };
  });
}
