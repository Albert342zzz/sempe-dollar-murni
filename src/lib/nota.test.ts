import { describe, expect, it } from "vitest";
import { debtFor, draftFromLines, draftTotals, linesFromDraft, payModeOf, recentShops, shopKey } from "./nota";

const flavorIds = ["original", "keju"];
const sizes = ["250 gr", "500 gr"];

describe("nota helpers", () => {
  it("matches shop names like the server does", () => {
    expect(shopKey("  Toko   Sari Rasa ")).toBe("toko sari rasa");
  });

  it("turns a saved receipt into form items and back, in catalog order", () => {
    const items = draftFromLines(
      [
        { flavorId: "keju", size: "250 gr", qty: 5, unitPrice: 12_000 },
        { flavorId: "original", size: "500 gr", qty: 2, unitPrice: 20_000 },
      ],
      flavorIds,
      sizes,
    );
    expect(items).not.toBeNull();
    expect(linesFromDraft(items!, flavorIds, sizes)).toEqual([
      { flavorId: "original", sizeLabel: "500 gr", qty: 2, unitPrice: 20_000 },
      { flavorId: "keju", sizeLabel: "250 gr", qty: 5, unitPrice: 12_000 },
    ]);
    expect(draftTotals(items!)).toEqual({ amount: 100_000, qty: 7 });
  });

  it("refuses receipts the phone form can't show", () => {
    expect(draftFromLines([{ flavorId: null, size: "250 gr", qty: 1, unitPrice: 1 }], flavorIds, sizes)).toBeNull();
    expect(draftFromLines([{ flavorId: "keju", size: "1 kg", qty: 1, unitPrice: 1 }], flavorIds, sizes)).toBeNull();
    const twice = { flavorId: "keju", size: "250 gr", qty: 1, unitPrice: 1 };
    expect(draftFromLines([twice, twice], flavorIds, sizes)).toBeNull();
  });

  it("skips empty quantities", () => {
    const items = { "keju|250 gr": { qty: "", price: "12000", touched: false }, "keju|500 gr": { qty: "0", price: "1", touched: false } };
    expect(linesFromDraft(items, flavorIds, sizes)).toEqual([]);
  });

  it("works out the piutang from how it was paid", () => {
    expect(debtFor("LUNAS", 100_000, 0)).toBe(0);
    expect(debtFor("BELUM", 100_000, 0)).toBe(100_000);
    expect(debtFor("SEBAGIAN", 100_000, 30_000)).toBe(70_000);
    expect(debtFor("SEBAGIAN", 100_000, 150_000)).toBe(0);
    expect(payModeOf(0, 100_000)).toBe("LUNAS");
    expect(payModeOf(100_000, 100_000)).toBe("BELUM");
    expect(payModeOf(70_000, 100_000)).toBe("SEBAGIAN");
  });

  it("lists the latest shops first, once each", () => {
    const shops = recentShops([
      { id: 1, customer: "Toko A", date: "2027-01-02" },
      { id: 2, customer: "toko a ", date: "2027-01-05" },
      { id: 3, customer: "Toko B", date: "2027-01-04" },
      { id: 4, customer: "", date: "2027-01-06" },
    ]);
    expect(shops).toEqual(["toko a", "Toko B"]);
  });
});
