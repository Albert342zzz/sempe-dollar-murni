import { describe, expect, it } from "vitest";
import {
  changeFromPrevious,
  materialMonths,
  materialsAt,
  monthlyTotals,
  onlyMonths,
  owedByShop,
  startedMonths,
} from "./history";
import type { Movement } from "./materials";
import type { MaterialCost } from "./hpp";

const mv = (id: number, type: Movement["type"], date: string, qty: number, totalPrice: number | null = null): Movement => ({
  id,
  type,
  date,
  qty,
  totalPrice,
  brand: null,
  supplier: null,
  note: null,
});

describe("months", () => {
  it("lists the months that have started", () => {
    expect(startedMonths(2027, "2027-03-15")).toEqual([1, 2, 3]);
    expect(startedMonths(2027, "2026-12-31")).toEqual([]);
    expect(startedMonths(2027, null)).toHaveLength(12);
  });

  it("sums values per key and month", () => {
    const t = monthlyTotals([
      { month: 1, key: "A", value: 100 },
      { month: 1, key: "A", value: 50 },
      { month: 3, key: "B", value: 70 },
      { month: 13, key: "B", value: 1 },
    ]);
    expect(t.get("A")?.slice(0, 3)).toEqual([150, 0, 0]);
    expect(t.get("B")?.slice(0, 3)).toEqual([0, 0, 70]);
    expect(onlyMonths(t.get("B")!, [1, 2]).slice(0, 4)).toEqual([0, 0, null, null]);
  });

  it("compares with the last month that has a value", () => {
    expect(changeFromPrevious([100, null, 150], 2)).toBeCloseTo(0.5);
    expect(changeFromPrevious([null, 100], 1)).toBeNull();
    expect(changeFromPrevious([0, 100], 1)).toBeNull();
    expect(changeFromPrevious([100, null], 1)).toBeNull();
  });
});

describe("owedByShop", () => {
  const lines = [
    { shop: "A", from: "2027-01-10", amount: 1000, payments: [{ date: "2027-02-05", amount: 400 }, { date: "2027-03-01", amount: 600 }] },
    { shop: "A", from: "2027-02-20", amount: 500, payments: [] },
    { shop: "B", from: "2027-01-01", amount: 300, payments: [] },
  ];

  it("counts what was still unpaid at each month end", () => {
    expect(Object.fromEntries(owedByShop(lines, "2027-01-31"))).toEqual({ A: 1000, B: 300 });
    expect(Object.fromEntries(owedByShop(lines, "2027-02-28"))).toEqual({ A: 1100, B: 300 });
    expect(Object.fromEntries(owedByShop(lines, "2027-03-31"))).toEqual({ A: 500, B: 300 });
  });
});

describe("materialMonths", () => {
  const moves = [
    mv(1, "OPNAME", "2027-01-01", 10, 100_000),
    mv(2, "BELI", "2027-01-15", 20, 240_000),
    mv(3, "PAKAI", "2027-02-10", 25),
    mv(4, "BELI", "2027-03-03", 10, 150_000),
    mv(5, "BELI", "2027-03-20", 10, 130_000),
  ];

  it("gives each month's purchase price, carrying the last one over", () => {
    const r = materialMonths(moves, 2027, [1, 2, 3, 4]);
    expect(r.bought.slice(0, 4)).toEqual([12_000, null, 14_000, null]);
    expect(r.price.slice(0, 4)).toEqual([12_000, 12_000, 14_000, 14_000]);
    expect(r.carried.slice(0, 4)).toEqual([false, true, false, true]);
    expect(r.stock.slice(0, 4)).toEqual([30, 5, 25, 25]);
  });

  it("is empty before the first movement", () => {
    const r = materialMonths([mv(1, "BELI", "2027-03-01", 1, 5000)], 2027, [1, 2, 3]);
    expect(r.price.slice(0, 3)).toEqual([null, null, 5000]);
    expect(r.stock.slice(0, 3)).toEqual([null, null, 1]);
  });

  it("re-prices materials as of a date", () => {
    const base: MaterialCost = { id: 9, name: "Tepung", unit: "kg", category: "BAHAN", archived: false, avgPrice: 1, lastPrice: 1, stock: 0, minStock: 0 };
    const [jan] = materialsAt([base], new Map([[9, moves]]), "2027-01-31");
    expect(jan.lastPrice).toBe(12_000);
    expect(jan.stock).toBe(30);
    const [mar] = materialsAt([base], new Map([[9, moves]]), "2027-03-31");
    expect(mar.lastPrice).toBe(13_000);
  });
});
