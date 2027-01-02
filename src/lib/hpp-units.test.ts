import { describe, expect, it } from "vitest";
import { inStockUnit, needsPieceWeight, pieceText, sharedPerBatch, shoppingList, unitsFor } from "./hpp";

const coconut = { unit: "pcs", pieceGrams: 400 };
const eggs = { unit: "kg", pieceGrams: 60 };

describe("things counted per piece and used by weight", () => {
  it("turns kg into pieces and pieces into kg", () => {
    expect(inStockUnit(2, "kg", coconut)).toBe(5);
    expect(inStockUnit(200, "gram", coconut)).toBe(0.5);
    expect(inStockUnit(3, "pcs", coconut)).toBe(3);
    expect(inStockUnit(10, "pcs", eggs)).toBeCloseTo(0.6);
  });
  it("is unknown without a weight, or for another kind of unit", () => {
    expect(inStockUnit(2, "kg", { unit: "pcs" })).toBeNull();
    expect(inStockUnit(2, "ml", coconut)).toBeNull();
  });
  it("offers both kinds of unit and says which needs the weight", () => {
    expect(unitsFor({ unit: "pcs" })).toEqual(expect.arrayContaining(["pcs", "kg", "gram"]));
    expect(needsPieceWeight("kg", coconut)).toBe(true);
    expect(needsPieceWeight("pcs", coconut)).toBe(false);
    expect(new Set(unitsFor(eggs)).size).toBe(unitsFor(eggs).length);
    expect(pieceText(coconut)).toBe("1 pcs kira-kira 400 gram");
  });
  it("buys whole pieces", () => {
    const m = { id: 1, name: "Kelapa", category: "BAHAN" as const, archived: false, minStock: 0, stock: 1, avgPrice: 9_000, lastPrice: 9_000, ...coconut };
    const list = shoppingList([{ flavorId: "a", sizeId: 1, qty: 1 }], {
      recipes: new Map([["a", { flavorId: "a", yieldKg: 1, otherCost: 0, items: [{ materialId: 1, qty: 1.5, unit: "kg" }] }]]),
      packaging: new Map(),
      sizes: [{ id: 1, label: "1kg", netGrams: 1000 }],
      materials: new Map([[1, m]]),
    });
    expect(JSON.stringify(list)).toContain('"toBuy":3');
  });
});

describe("gas, wages and the like", () => {
  it("adds the share of one batch", () => {
    expect(sharedPerBatch([{ amount: 20_000, batches: 4 }, { amount: 300_000, batches: 6 }])).toBe(55_000);
    expect(sharedPerBatch([])).toBe(0);
  });
});
