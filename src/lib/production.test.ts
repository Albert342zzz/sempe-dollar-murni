import { describe, expect, it } from "vitest";
import { batchUsage, checkBatches, packagingUse, shortages, type StockMaterial } from "./production";
import { deepestShortage, formatPacks, packsToBuy, replayMovements, type Movement } from "./materials";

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

describe("packaging", () => {
  const stock = new Map<number, StockMaterial>([
    [10, { id: 10, name: "Karton", unit: "pcs", stock: 20, avgPrice: 5_000, pack: null, countedSince: "2027-01-01" }],
    [11, { id: 11, name: "Label", unit: "pcs", stock: 30, avgPrice: 100, pack: null, countedSince: "2027-01-01" }],
    [12, { id: 12, name: "Plastik", unit: "pcs", stock: 0, avgPrice: null, pack: null, countedSince: null }],
    [13, { id: 13, name: "Lem", unit: "kg", stock: 1, avgPrice: 40_000, pack: null, countedSince: "2027-01-01" }],
  ]);
  const perSize = new Map([
    [1, [{ materialId: 10, qty: 1, unit: "pcs" }, { materialId: 11, qty: 2, unit: "pcs" }, { materialId: 13, qty: 5, unit: "gram" }]],
    [2, [{ materialId: 12, qty: 1, unit: "pcs" }, { materialId: 11, qty: 1, unit: "pcs" }]],
  ]);
  const use = (packed: { sizeId: number; qty: number }[], date = "2027-01-05", back?: Map<number, number>) => packagingUse(packed, perSize, stock, date, back);

  it("adds up what every filled package takes, over all sizes", () => {
    const { rows } = use([{ sizeId: 1, qty: 11 }, { sizeId: 2, qty: 4 }]);
    expect(rows.map((r) => [r.name, r.qty, r.after])).toEqual([["Karton", 11, 9], ["Label", 26, 4], ["Lem", 0.055, 0.945]]);
  });

  it("leaves out packaging whose stock was never counted, or only later", () => {
    expect(use([{ sizeId: 2, qty: 4 }]).uncounted).toEqual(["Plastik"]);
    expect(use([{ sizeId: 1, qty: 1 }], "2026-12-30")).toMatchObject({ rows: [], uncounted: ["Karton", "Label", "Lem"] });
  });

  it("names sizes without packaging, and gives back what an edited run took", () => {
    expect(use([{ sizeId: 3, qty: 2 }])).toEqual({ rows: [], uncounted: [], unsetSizes: [3] });
    expect(use([{ sizeId: 1, qty: 25 }], undefined, new Map([[10, 11]])).rows[0]).toMatchObject({ available: 31, after: 6 });
  });

  it("lets a purchase through while the stock is short, and heals with it", () => {
    const mv = (id: number, type: Movement["type"], date: string, qty: number): Movement => ({ id, type, date, qty, totalPrice: null, brand: null, supplier: null, note: null });
    const short = [mv(1, "OPNAME", "2027-01-01", 10), mv(2, "PAKAI", "2027-01-05", 60)];
    expect(deepestShortage(short)).toBe(50);
    const bought = [...short, mv(3, "BELI", "2027-01-06", 100)];
    expect(deepestShortage(bought)).toBe(50); // no worse, so it is accepted
    expect(replayMovements(bought).stock).toBe(50);
    expect(deepestShortage([...short, mv(3, "PAKAI", "2027-01-06", 1)])).toBe(51); // worse: refused
    expect(replayMovements(short.slice(1)).countedSince).toBeNull();
    expect(deepestShortage(short.slice(0, 1))).toBe(0);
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
