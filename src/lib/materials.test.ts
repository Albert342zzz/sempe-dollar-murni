import { describe, it, expect } from "vitest";
import {
  isIsoDate,
  materialStatus,
  replayMovements,
  todayWib,
  type Movement,
  type MovementType,
} from "./materials";

let nextId = 1;
const mv = (
  type: MovementType,
  date: string,
  qty: number,
  totalPrice: number | null = null
): Movement => ({
  id: nextId++,
  type,
  date,
  qty,
  totalPrice,
  brand: null,
  supplier: null,
  note: null,
});

describe("replayMovements", () => {
  it("uses a weighted average price", () => {
    const s = replayMovements([
      mv("BELI", "2026-11-01", 20, 240000),
      mv("BELI", "2026-11-10", 50, 625000),
    ]);
    expect(s.stock).toBe(70);
    expect(Math.round(s.avgPrice!)).toBe(12357);
  });

  it("keeps the average when stock is used, and resets it after running out", () => {
    const s = replayMovements([
      mv("BELI", "2026-11-01", 10, 100000),
      mv("PAKAI", "2026-11-02", 10),
      mv("BELI", "2026-11-03", 5, 75000),
    ]);
    expect(s.stock).toBe(5);
    expect(s.avgPrice).toBe(15000);
  });

  it("treats opname as an absolute count and reports the difference", () => {
    const s = replayMovements([
      mv("BELI", "2026-11-01", 10, 100000),
      mv("OPNAME", "2026-11-05", 8),
      // Backdated entry: must not change the counted stock.
      mv("PAKAI", "2026-11-03", 1),
    ]);
    expect(s.stock).toBe(8);
    expect(s.history[2]).toMatchObject({ type: "OPNAME", delta: -1, balance: 8 });
    expect(s.avgPrice).toBe(10000);
  });

  it("values unpriced opening stock at the first purchase price", () => {
    const s = replayMovements([
      mv("OPNAME", "2026-11-01", 5),
      mv("BELI", "2026-11-02", 5, 50000),
    ]);
    expect(s.stock).toBe(10);
    expect(s.avgPrice).toBe(10000);
  });

  it("flags the date stock would go negative", () => {
    const s = replayMovements([
      mv("PAKAI", "2026-11-01", 2),
      mv("BELI", "2026-11-02", 5, 50000),
    ]);
    expect(s.negativeOn).toBe("2026-11-01");
  });

  it("does not accumulate floating point error", () => {
    const s = replayMovements([
      mv("BELI", "2026-11-01", 0.3, 3000),
      mv("PAKAI", "2026-11-02", 0.1),
      mv("PAKAI", "2026-11-03", 0.2),
    ]);
    expect(s.stock).toBe(0);
    expect(s.negativeOn).toBeNull();
  });
});

describe("helpers", () => {
  it("derives status", () => {
    expect(materialStatus(0, 0)).toBe("HABIS");
    expect(materialStatus(8, 10)).toBe("MENIPIS");
    expect(materialStatus(8, 0)).toBe("AMAN");
  });

  it("validates dates and uses WIB for today", () => {
    expect(isIsoDate("2026-02-30")).toBe(false);
    expect(isIsoDate("2026-02-28")).toBe(true);
    expect(todayWib(new Date("2026-11-30T18:00:00Z"))).toBe("2026-12-01");
  });
});

describe("last purchase price", () => {
  it("remembers the latest price and the average before it", () => {
    const s = replayMovements([
      mv("BELI", "2027-01-01", 20, 200000), // 10.000/kg
      mv("PAKAI", "2027-01-05", 5),
      mv("BELI", "2027-01-10", 10, 200000), // 20.000/kg
    ]);
    expect(s.lastPrice).toBe(20000);
    expect(s.lastBuy).toEqual({ date: "2027-01-10", price: 20000, before: 10000 });
    // 15 kg at 10.000 + 10 kg at 20.000 = 350.000 / 25 kg
    expect(s.avgPrice).toBe(14000);
  });

  it("has no previous average on the first purchase", () => {
    const s = replayMovements([mv("BELI", "2027-01-01", 5, 50000)]);
    expect(s.lastBuy).toEqual({ date: "2027-01-01", price: 10000, before: null });
  });
});
