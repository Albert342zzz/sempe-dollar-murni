import { describe, it, expect } from "vitest";
import {
  byLast,
  compatibleUnits,
  convertQty,
  hppHistory,
  marginOf,
  priceChanges,
  priceImpact,
  productCost,
  shoppingList,
  sizeKg,
  type MaterialCost,
  type RecipeData,
} from "./hpp";

const material = (
  id: number,
  name: string,
  unit: string,
  avgPrice: number | null,
  stock = 0,
  minStock = 0
): MaterialCost => ({
  id,
  name,
  unit,
  category: "BAHAN",
  archived: false,
  avgPrice,
  stock,
  minStock,
});

const toMap = (list: MaterialCost[]) => new Map(list.map((m) => [m.id, m]));

const flour = material(1, "Tepung", "kg", 12000, 3, 5);
const sugar = material(2, "Gula", "kg", 18000);
const bag = material(3, "Plastik", "pcs", 350, 1000);
const materials = toMap([flour, sugar, bag]);

// Batch: 10 kg flour (120.000) + 500 g sugar (9.000) + 21.000 other = 150.000
// for 10 kg of product, so 15.000 per kg.
const recipe: RecipeData = {
  flavorId: "keju",
  yieldKg: 10,
  otherCost: 21000,
  items: [
    { materialId: 1, qty: 10, unit: "kg" },
    { materialId: 2, qty: 500, unit: "gram" },
  ],
};
const packaging = [{ materialId: 3, qty: 1, unit: "pcs" }];

describe("units and sizes", () => {
  it("converts only within the same kind", () => {
    expect(convertQty(500, "gram", "kg")).toBe(0.5);
    expect(convertQty(2, "liter", "ml")).toBe(2000);
    expect(convertQty(1, "kg", "pcs")).toBeNull();
    expect(compatibleUnits("kg")).toEqual(["kg", "gram"]);
    expect(compatibleUnits("pcs")).toEqual(["pcs"]);
  });

  it("reads net weight from size labels", () => {
    expect(sizeKg("250gr")).toBe(0.25);
    expect(sizeKg("3kg (karton)")).toBe(3);
    expect(sizeKg("1,5kg")).toBe(1.5);
    expect(sizeKg("Besar")).toBeNull();
  });
});

describe("productCost", () => {
  it("adds dough by weight and packaging per piece", () => {
    const c = productCost(recipe, packaging, 0.25, materials);
    expect(c).toEqual({ ok: true, hpp: 4100, dough: 3750, packaging: 350 });
    expect(marginOf(8200, 4100)).toBe(0.5);
    expect(marginOf(0, 4100)).toBeNull();
  });

  it("is incomplete without recipe, packaging or a price", () => {
    expect(productCost(undefined, [], 0.25, materials)).toEqual({
      ok: false,
      missing: ["Resep belum diisi", "Kemasan belum diisi"],
    });
    const noPrice = toMap([flour, { ...sugar, avgPrice: null }, bag]);
    expect(productCost(recipe, packaging, 0.25, noPrice)).toEqual({
      ok: false,
      missing: ["Gula: belum ada harga"],
    });
  });
});

describe("shoppingList", () => {
  const ctx = {
    recipes: new Map([["keju", recipe]]),
    packaging: new Map([[1, packaging]]),
    sizes: [
      { id: 1, label: "250gr" },
      { id: 2, label: "3kg (karton)" },
    ],
    materials,
  };

  it("subtracts stock from what the plan needs", () => {
    // 40 x 250gr = 10 kg = exactly one batch.
    const { rows } = shoppingList([{ flavorId: "keju", sizeId: 1, qty: 40 }], ctx);
    const row = (id: number) => rows.find((r) => r.material.id === id)!;
    expect(row(1)).toMatchObject({ need: 10, toBuy: 7, cost: 84000 });
    expect(row(2)).toMatchObject({ need: 0.5, toBuy: 0.5, cost: 9000 });
    expect(row(3)).toMatchObject({ need: 40, toBuy: 0, cost: 0 });
  });

  it("can keep the minimum stock in reserve", () => {
    const { rows } = shoppingList(
      [{ flavorId: "keju", sizeId: 1, qty: 40 }],
      ctx,
      true
    );
    expect(rows.find((r) => r.material.id === 1)!.toBuy).toBe(12);
  });

  it("reports products it could not count", () => {
    const r = shoppingList(
      [
        { flavorId: "durian", sizeId: 1, qty: 5 },
        { flavorId: "keju", sizeId: 2, qty: 5 },
        { flavorId: "kopi", sizeId: 2, qty: 0 },
      ],
      ctx
    );
    expect(r.noRecipe).toEqual(["durian"]);
    expect(r.noPackaging).toEqual([2]);
  });
});

describe("price changes", () => {
  // Flour: average 12.000 in stock, but the last bag cost 24.000.
  const pricey: MaterialCost = {
    ...flour,
    lastPrice: 24000,
    lastBuy: { date: "2027-01-20", price: 24000, before: 12000 },
  };
  const data = {
    flavors: [{ id: "keju", name: "Keju" }],
    sizes: [{ id: 7, label: "250gr" }],
    prices: [{ flavorId: "keju", sizeId: 7, price: 10000 }],
    materials: [pricey, sugar, bag],
    recipes: [recipe],
    packaging: [{ sizeId: 7, items: packaging }],
  };

  it("values with the latest purchase price", () => {
    const m = toMap(data.materials);
    // 10 kg flour at 24.000 = 240.000 + 9.000 + 21.000 = 270.000 / 10 kg
    const now = productCost(recipe, packaging, 0.25, m, byLast);
    expect(now.ok && now.hpp).toBe(27000 * 0.25 + 350);
    const avg = productCost(recipe, packaging, 0.25, m);
    expect(avg.ok && avg.hpp).toBe(15000 * 0.25 + 350);
  });

  it("flags notable moves since a date", () => {
    expect(priceChanges(data.materials, "2027-01-01").map((c) => c.change)).toEqual([1]);
    expect(priceChanges(data.materials, "2027-02-01")).toEqual([]);
  });

  it("shows how one price move hits each product", () => {
    const [row] = priceImpact(1, 12000, data);
    expect(row.before).toBe(15000 * 0.25 + 350);
    expect(row.after).toBe(27000 * 0.25 + 350);
    expect(row.marginAfter).toBeCloseTo((10000 - 7100) / 10000);
  });

  it("weights monthly HPP by the kg produced", () => {
    const h = hppHistory([
      { date: "2027-01-03", flavorId: "keju", flavor: "Keju", outputKg: 10, cost: 150000, complete: true },
      { date: "2027-01-20", flavorId: "keju", flavor: "Keju", outputKg: 30, cost: 810000, complete: true },
      { date: "2027-01-21", flavorId: "keju", flavor: "Keju", outputKg: 5, cost: 1, complete: false },
    ]);
    expect(h.points.map((p) => p.perKg)).toEqual([15000, 27000]);
    expect(h.monthly).toEqual([{ flavor: "Keju", perKg: [24000] }]);
  });
});
