import { describe, expect, it } from "vitest";
import { cleanTierName, priceNote, shopPrice, shopPriceList } from "./price-tiers";
import { tierPrices, type HppData } from "./hpp";

describe("shop prices", () => {
  const general = { "wijen|250gr": 20000, "keju|250gr": 25000 };
  const kulakan = { "wijen|250gr": 18000 };
  const special = { "keju|250gr": 22000 };

  it("picks special, then group, then general", () => {
    expect(shopPrice("wijen|250gr", general, kulakan, special)).toBe(18000);
    expect(shopPrice("keju|250gr", general, kulakan, special)).toBe(22000);
    expect(shopPrice("keju|250gr", general, kulakan)).toBe(25000);
    expect(shopPrice("wijen|250gr", general)).toBe(20000);
    expect(shopPrice("kopi|250gr", general, kulakan)).toBe(0);
  });

  it("merges a shop's own prices with special ones on top", () => {
    expect(shopPriceList(kulakan, { "wijen|250gr": 17500 })).toEqual({ "wijen|250gr": 17500 });
    expect(shopPriceList(kulakan, special)).toEqual({ "wijen|250gr": 18000, "keju|250gr": 22000 });
    expect(shopPriceList({}, {})).toBeUndefined();
    expect(shopPriceList()).toBeUndefined();
  });

  it("describes which prices a shop gets", () => {
    expect(priceNote("Kulakan", 0)).toBe("Pakai harga Kulakan");
    expect(priceNote("Kulakan", 3)).toBe("Pakai harga Kulakan + 3 harga khusus");
    expect(priceNote(null, 2)).toBe("Pakai harga khusus toko ini (2 produk)");
    expect(priceNote(null, 0)).toBeNull();
  });

  it("tidies group names", () => {
    expect(cleanTierName("  Luar   kota ")).toBe("Luar kota");
    expect(cleanTierName("x".repeat(60))).toHaveLength(40);
  });
});

describe("tierPrices", () => {
  const data: HppData = {
    flavors: [],
    sizes: [],
    materials: [],
    recipes: [],
    packaging: [],
    prices: [
      { flavorId: "wijen", sizeId: 1, price: 20000 },
      { flavorId: "keju", sizeId: 1, price: 25000 },
    ],
    tiers: [{ id: 7, name: "Kulakan", prices: [{ flavorId: "wijen", sizeId: 1, price: 18000 }] }],
  };
  const byKey = (list: { flavorId: string; price: number }[]) => Object.fromEntries(list.map((p) => [p.flavorId, p.price]));

  it("uses the group's price and falls back to the general one", () => {
    expect(byKey(tierPrices(data, 7))).toEqual({ wijen: 18000, keju: 25000 });
    expect(tierPrices(data, null)).toBe(data.prices);
    expect(tierPrices(data, 99)).toBe(data.prices);
  });
});
