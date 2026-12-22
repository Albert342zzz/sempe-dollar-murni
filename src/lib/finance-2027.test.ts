import { describe, expect, it } from "vitest";
import { periodStock, stockValue, type StockMove, type StockSale } from "./product-stock";
import { balances, periodFlows, type AccountInfo, type Flow } from "./accounts";
import { runningCount, shiftDay } from "./attendance";
import { materialValueAt, monthResult } from "./profit";
import type { Movement } from "./materials";

describe("finished goods stock", () => {
  const K = "keju|1";
  const moves: StockMove[] = [
    { date: "2027-01-01", key: K, type: "OPNAME", qty: 50 },
    { date: "2027-01-10", key: K, type: "MASUK", qty: 30 },
    { date: "2027-01-20", key: K, type: "RUSAK", qty: 2 },
    { date: "2027-02-01", key: K, type: "OPNAME", qty: 40 },
  ];
  const sales: StockSale[] = [
    { date: "2026-12-15", key: K, qty: 99 }, // before tracking: ignored
    { date: "2027-01-01", key: K, qty: 10 }, // same day as the opname: counts after it
    { date: "2027-01-15", key: K, qty: 25 },
  ];

  it("follows opname + in − damaged − sold, with the next opname as the correction", () => {
    const row = periodStock(moves, sales, "2027-01-01", "2027-02-01").get(K)!;
    expect(row).toMatchObject({ opening: 50, masuk: 30, rusak: 2, sold: 35, closing: 40, lastOpname: "2027-02-01" });
    expect(row.adjust).toBe(40 - (50 + 30 - 2 - 35));
  });

  it("skips products whose tracking starts later", () => {
    expect(periodStock(moves, sales, "2026-12-01", "2027-01-01").size).toBe(0);
  });

  it("values stock, ignoring negatives and counting what has no value", () => {
    const v = stockValue(moves, sales, "2027-01-16", (k) => (k === K ? 1000 : undefined));
    expect(v).toEqual({ value: (50 + 30 - 35) * 1000, unvalued: 0 });
    const other: StockMove[] = [{ date: "2027-01-01", key: "x|1", type: "MASUK", qty: 5 }];
    expect(stockValue(other, [], "2027-01-02", () => undefined)).toEqual({ value: 0, unvalued: 5 });
  });
});

describe("cash & bank balances", () => {
  const accounts: AccountInfo[] = [
    { id: 1, name: "Kas", openingBalance: 1000, openingDate: "2027-01-01", isDefault: true },
    { id: 2, name: "Bank", openingBalance: 5000, openingDate: "2027-01-01", isDefault: false },
  ];
  const flows: Flow[] = [
    { date: "2026-12-31", accountId: null, amount: 999, source: "sale", label: "before opening" },
    { date: "2027-01-02", accountId: null, amount: 300, source: "sale", label: "a" },
    { date: "2027-01-03", accountId: 1, amount: -100, source: "expense", label: "b" },
    { date: "2027-01-04", accountId: 1, amount: -500, source: "transfer", label: "c" },
    { date: "2027-01-04", accountId: 2, amount: 500, source: "transfer", label: "c" },
    { date: "2027-02-01", accountId: 2, amount: -50, source: "out", label: "d" },
  ];

  it("adds flows from the opening date, entries without account go to the default", () => {
    const b = balances(accounts, flows);
    expect(b.get(1)).toBe(1000 + 300 - 100 - 500);
    expect(b.get(2)).toBe(5000 + 500 - 50);
    expect(balances(accounts, flows, "2027-01-31").get(2)).toBe(5500);
  });

  it("sums a period's money in and out per account", () => {
    const m = periodFlows(accounts, flows, "2027-01-01", "2027-01-31");
    expect(m.get(1)).toMatchObject({ in: 300, out: 600 });
    expect(m.get(2)).toMatchObject({ in: 500, out: 0 });
  });
});

describe("attendance", () => {
  const carried = { days: 215, date: "2026-12-31" };
  const before = { masuk: 20, ijin: 1 };

  it("adds the days worked after the carried-over count", () => {
    expect(runningCount(carried, before, "2027-01-25", "MASUK")).toEqual({ masuk: 236, ijin: 1 });
    expect(runningCount(carried, before, "2027-01-25", "IJIN")).toEqual({ masuk: 235, ijin: 2 });
    expect(runningCount(carried, before, "2027-01-25", null)).toEqual({ masuk: 235, ijin: 1 });
  });

  it("does not count the opening day twice, and shows nothing before it", () => {
    expect(runningCount(carried, { masuk: 0, ijin: 0 }, "2026-12-31", "MASUK")).toEqual({ masuk: 215, ijin: 0 });
    expect(runningCount(carried, { masuk: 0, ijin: 0 }, "2026-12-30", "MASUK")).toEqual({ masuk: 0, ijin: 0 });
  });

  it("counts every mark when there is no opening, and restarts after THR", () => {
    expect(runningCount({ days: 0, date: null }, { masuk: 3, ijin: 0 }, "2027-01-05", "MASUK")).toEqual({ masuk: 4, ijin: 0 });
    expect(runningCount({ days: 0, date: "2027-03-05" }, { masuk: 2, ijin: 0 }, "2027-03-08", "MASUK")).toEqual({ masuk: 3, ijin: 0 });
  });

  it("moves between days", () => {
    expect(shiftDay("2027-01-01", -1)).toBe("2026-12-31");
    expect(shiftDay("2028-02-28", 1)).toBe("2028-02-29");
  });
});

describe("profit and loss", () => {
  it("counts stock growth as not-yet-cost", () => {
    const r = monthResult({
      month: 1,
      sales: 10_000,
      business: [{ label: "bahan", amount: 6_000 }],
      household: [{ label: "rt", amount: 1_000 }],
      otherIn: 100,
      otherOut: 50,
      materialOpen: 2_000,
      materialClose: 3_000,
      goodsOpen: 500,
      goodsClose: 400,
    });
    expect(r.stockChange).toBe(900);
    expect(r.operating).toBe(10_000 - 6_000 + 900);
    expect(r.net).toBe(r.operating + 100 - 50 - 1_000);
  });

  it("values materials at the start of a day, including that day's opname", () => {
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
    const flour = [mv(1, "OPNAME", "2027-01-01", 10, 100_000), mv(2, "BELI", "2027-01-05", 10, 120_000), mv(3, "PAKAI", "2027-01-06", 5)];
    expect(materialValueAt([flour], "2027-01-01")).toEqual({ value: 100_000, unvalued: 0 });
    expect(materialValueAt([flour], "2027-02-01")).toEqual({ value: 15 * 11_000, unvalued: 0 });
    expect(materialValueAt([[mv(4, "BELI", "2027-01-02", 3)]], "2027-02-01")).toEqual({ value: 0, unvalued: 1 });
  });
});
