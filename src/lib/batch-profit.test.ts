import { describe, expect, it } from "vitest";
import { batchProfits, type ProductionRun } from "./batch-profit";
import { byLast, hppTable, type HppData } from "./hpp";

const material = (id: number, unit: string, price: number) => ({ id, name: `m${id}`, unit, category: "BAHAN" as const, archived: false, avgPrice: price, lastPrice: price, stock: 0, minStock: 0 });
const data: HppData = {
  flavors: [{ id: "keju", name: "Keju" }, { id: "kopi", name: "Kopi" }],
  sizes: [{ id: 1, label: "250gr" }, { id: 2, label: "3kg" }, { id: 3, label: "500gr" }],
  prices: [{ flavorId: "keju", sizeId: 1, price: 12_000 }, { flavorId: "keju", sizeId: 2, price: 120_000 }, { flavorId: "keju", sizeId: 3, price: 0 }],
  materials: [material(1, "kg", 20_000), material(2, "pcs", 1_000)],
  recipes: [{ flavorId: "keju", yieldKg: 12, otherCost: 40_000, items: [{ materialId: 1, qty: 10, unit: "kg" }] }], // 240.000 for 12 kg
  packaging: [1, 2, 3].map((sizeId) => ({ sizeId, items: [{ materialId: 2, qty: 1, unit: "pcs" }] })),
};
const run = (over: Partial<ProductionRun>): ProductionRun => ({ date: "2027-01-10", flavorId: "keju", flavor: "Keju", outputKg: 12, cost: 240_000, complete: true, batches: 1, packed: [{ sizeId: 2, qty: 4 }], ...over });

describe("profit per recipe", () => {
  it("estimates one recipe per size, in step with the HPP", () => {
    const keju = batchProfits(data, [], "2027-01-01", byLast)[0];
    // 48 bags: sold for 576.000, made for 240.000 + 48 x 1.000
    expect(keju.sizes.get(1)).toMatchObject({ packs: 48, revenue: 576_000, cost: 288_000, profit: 288_000 });
    expect(keju.sizes.get(2)).toMatchObject({ packs: 4, revenue: 480_000, profit: 236_000 });
    expect(keju.sizes.has(3)).toBe(false); // no price
    expect(keju.estimate).toBe(262_000);
    expect(keju.sizes.get(1)!.profit).toBeCloseTo(48 * (12_000 - hppTable(data, byLast).get("keju|1")!));
    expect(keju.real).toBeNull();
  });

  it("averages what runs were really packed into, per recipe", () => {
    const runs = [
      run({ batches: 2, outputKg: 21, cost: 480_000, packed: [{ sizeId: 2, qty: 6 }, { sizeId: 1, qty: 10 }] }), // 840.000 - 480.000 - 16.000
      run({ outputKg: 12.6 }), // 480.000 - 240.000 - 4.000
    ];
    const { real } = batchProfits(data, runs, "2027-01-01", byLast)[0];
    expect(real).toMatchObject({ runs: 2, revenue: 440_000, profit: 580_000 / 3 });
    expect(real!.kg).toBeCloseTo(11.2);
    expect(real!.revenue - real!.cost).toBeCloseTo(real!.profit);
  });

  it("leaves out runs it can't count in full", () => {
    const skipped = [run({ date: "2026-12-31" }), run({ complete: false }), run({ packed: [] }), run({ packed: [{ sizeId: 3, qty: 2 }] }), run({ flavorId: null })];
    expect(batchProfits(data, skipped, "2027-01-01", byLast)[0].real).toBeNull();
    expect(batchProfits(data, [], "2027-01-01", byLast)[1]).toMatchObject({ hasRecipe: false, estimate: null, real: null });
  });
});
