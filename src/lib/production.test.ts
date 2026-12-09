import { describe, expect, it } from "vitest";
import { batchUsage, checkBatches, shortages, type StockMaterial } from "./production";
import { formatPacks, packsToBuy } from "./materials";

const materials = new Map<number, StockMaterial>([
  [1, { id: 1, name: "Terigu", unit: "kg", stock: 100, avgPrice: 12_000, pack: { name: "karung", size: 25 } }],
  [2, { id: 2, name: "Gula", unit: "kg", stock: 4, avgPrice: 15_000, pack: null }],
  [3, { id: 3, name: "Telur", unit: "pcs", stock: 300, avgPrice: null, pack: null }],
  [4, { id: 4, name: "Minyak", unit: "liter", stock: 10, avgPrice: 20_000, pack: null }],
]);

describe("batchUsage", () => {
  const recipe = [
    { materialId: 1, qty: 10, unit: "kg" },
    { materialId: 2, qty: 1500, unit: "gram" }, // recipe in grams, stock in kg
    { materialId: 3, qty: 40, unit: "pcs" },
  ];

  it("multiplies the recipe and converts to the stock unit", () => {
    const { rows, problems } = batchUsage(recipe, 3, materials);
    expect(problems).toEqual([]);
    expect(rows.map((r) => [r.name, r.qty, r.after])).toEqual([
      ["Terigu", 30, 70],
      ["Gula", 4.5, -0.5],
      ["Telur", 120, 180],
    ]);
    expect(shortages(rows).map((r) => r.name)).toEqual(["Gula"]);
  });

  it("costs the run at average prices and flags unpriced materials", () => {
    const { materialCost, costComplete } = batchUsage(recipe, 1, materials);
    expect(materialCost).toBe(10 * 12_000 + 1.5 * 15_000);
    expect(costComplete).toBe(false);
    expect(batchUsage(recipe.slice(0, 2), 0.5, materials)).toMatchObject({ materialCost: 5 * 12_000 + 0.75 * 15_000, costComplete: true });
  });

  it("counts back what the edited run already took", () => {
    const { rows } = batchUsage(recipe.slice(1, 2), 3, materials, new Map([[2, 3]]));
    expect(rows[0]).toMatchObject({ available: 7, after: 2.5 });
  });

  it("reports units that can't be converted", () => {
    const { rows, problems } = batchUsage([{ materialId: 4, qty: 2, unit: "kg" }], 1, materials);
    expect(rows).toEqual([]);
    expect(problems[0]).toMatch(/Satuan Minyak/);
  });
});

describe("batches", () => {
  it("accepts halves, refuses zero and silly values", () => {
    expect(checkBatches(1)).toBeNull();
    expect(checkBatches(2.5)).toBeNull();
    expect(checkBatches(0)).toMatch(/lebih dari 0/);
    expect(checkBatches(5000)).toMatch(/maksimal/);
    expect(checkBatches(1.23456)).toMatch(/koma/);
  });
});

describe("packs", () => {
  const karung = { name: "karung", size: 25 };
  it("shows stock in whole packs plus the rest", () => {
    expect(formatPacks(100, "kg", karung)).toBe("4 karung");
    expect(formatPacks(105, "kg", karung)).toBe("4 karung + 5 kg");
    expect(formatPacks(12.5, "kg", karung)).toBe("0,5 karung");
    expect(formatPacks(0, "kg", karung)).toBeNull();
    expect(formatPacks(10, "kg", null)).toBeNull();
  });
  it("rounds purchases up to whole packs", () => {
    expect(packsToBuy(30, karung)).toBe(2);
    expect(packsToBuy(50, karung)).toBe(2);
    expect(packsToBuy(50.001, karung)).toBe(3);
  });
});
