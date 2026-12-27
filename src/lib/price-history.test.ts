import { describe, expect, it } from "vitest";
import { diffPrices, groupSaves, saveSummary, type PriceLogRow } from "./price-history";

const p = (flavorId: string, sizeId: number, price: number) => ({ flavorId, sizeId, price });

describe("price history", () => {
  it("keeps only prices that changed", () => {
    expect(diffPrices([p("keju", 1, 40_000), p("wijen", 1, 30_000)], [p("keju", 1, 42_000), p("wijen", 1, 30_000)], "UMUM")).toEqual([{ flavorId: "keju", sizeId: 1, oldPrice: 40_000, newPrice: 42_000 }]);
  });

  it("knows a first price, a cleared one, and that Rp 0 means different things", () => {
    expect(diffPrices([p("keju", 1, 0)], [p("keju", 1, 42_000)], "UMUM")).toMatchObject([{ oldPrice: null, newPrice: 42_000 }]);
    expect(diffPrices([p("keju", 1, 0)], [], "UMUM")).toEqual([]);
    expect(diffPrices([p("keju", 1, 38_000)], [], "GOLONGAN")).toMatchObject([{ oldPrice: 38_000, newPrice: null }]);
    expect(diffPrices([], [p("keju", 1, 0)], "TOKO")).toMatchObject([{ oldPrice: null, newPrice: 0 }]);
  });

  it("shows one save as one entry, on the Indonesian date", () => {
    const row = (id: number, changedAt: string, oldPrice: number | null, newPrice: number | null, listName = "Eceran (umum)"): PriceLogRow => ({ id, changedAt, kind: "UMUM", listName, flavorId: "keju", flavorName: "Keju", sizeLabel: "250gr", oldPrice, newPrice });
    const late = "2027-01-04T18:30:00.000Z"; // 01:30 on the 5th in WIB
    const saves = groupSaves([row(1, "2027-01-02T03:00:00.000Z", 1, 2), row(2, late, 1, 2), row(3, late, 3, 2), row(4, late, null, 2), row(5, late, 1, 2, "Kulakan")]);
    expect(saves.map((s) => [s.date, s.listName, s.rows.length])).toEqual([["2027-01-05", "Eceran (umum)", 3], ["2027-01-05", "Kulakan", 1], ["2027-01-02", "Eceran (umum)", 1]]);
    expect(saveSummary(saves[0])).toBe("1 harga naik, 1 turun, 1 diisi atau dikosongkan");
  });
});
