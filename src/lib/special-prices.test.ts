import { describe, expect, it } from "vitest";
import { priceTag } from "./price-tiers";
import { groupSpecials, specialChanges } from "./special-prices";

const catalog = { flavors: [{ id: "wijen" }, { id: "keju" }, { id: "kopi" }], sizes: [{ id: 1 }, { id: 2 }] };

describe("special prices", () => {
  it("groups the flavors that share a size and price", () => {
    expect(groupSpecials({ "keju|1": 14_000, "wijen|1": 14_000, "kopi|1": 15_000, "wijen|2": 14_000 }, catalog)).toEqual([
      { sizeId: 1, price: 14_000, flavorIds: ["wijen", "keju"] },
      { sizeId: 1, price: 15_000, flavorIds: ["kopi"] },
      { sizeId: 2, price: 14_000, flavorIds: ["wijen"] },
    ]);
  });

  it("saves only what changed", () => {
    const from = { sizeId: 1, price: 14_000, flavorIds: ["wijen", "keju"] };
    expect(specialChanges(null, from)).toHaveLength(2);
    expect(specialChanges(from, from)).toEqual([]);
    expect(specialChanges(from, { ...from, flavorIds: ["wijen", "kopi"] })).toEqual([
      { flavorId: "keju", sizeId: 1, price: null },
      { flavorId: "kopi", sizeId: 1, price: 14_000 },
    ]);
    expect(specialChanges(from, { ...from, sizeId: 2, flavorIds: ["wijen"] })).toEqual([
      { flavorId: "wijen", sizeId: 1, price: null },
      { flavorId: "keju", sizeId: 1, price: null },
      { flavorId: "wijen", sizeId: 2, price: 14_000 },
    ]);
  });
});

describe("the tag next to a price", () => {
  const shop = { special: { "wijen|250gr": 14_000 }, tier: { name: "Kulakan", list: { "wijen|250gr": 14_500, "keju|250gr": 14_500 } } };
  it("says why a price isn't the general one", () => {
    expect(priceTag("wijen|250gr", 14_000, shop)).toBe("harga khusus");
    expect(priceTag("keju|250gr", 14_500, shop)).toBe("harga Kulakan");
    expect(priceTag("wijen|250gr", 13_000, shop)).toBeNull(); // typed by hand
    expect(priceTag("kopi|250gr", 15_000, shop)).toBeNull();
    expect(priceTag("wijen|250gr", 14_000, undefined)).toBeNull();
  });
});
