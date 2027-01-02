import { describe, expect, it } from "vitest";
import { monthlyAmounts, rankShops, share, type ShopSale } from "./shop-sales";

const sale = (shopId: number | null, receiptId: number | null, month: number, amount: number): ShopSale => ({
  shopId, shop: shopId === null ? "Tanpa nama toko" : `Toko ${shopId}`, receiptId, year: 2027, month, qty: 1, amount,
});

describe("sales per shop", () => {
  const sales = [sale(1, 10, 1, 100), sale(2, 11, 1, 300), sale(1, 12, 2, 150), sale(null, 13, 1, 900), sale(null, null, 1, 50)];

  it("ranks the shops and keeps what has no name last", () => {
    expect(rankShops(sales).map((s) => [s.shopId, s.receipts, s.amount])).toEqual([[2, 1, 300], [1, 2, 250], [null, 1, 950]]);
  });

  it("adds up the months of one year", () => {
    expect(monthlyAmounts([...sales, { ...sale(1, 14, 1, 999), year: 2026 }], 2027).slice(0, 3)).toEqual([1350, 150, 0]);
  });

  it("writes shares without a misleading 0%", () => {
    expect([share(1, 3), share(1, 1000), share(0, 10), share(5, 0)]).toEqual(["33%", "<1%", "0%", "0%"]);
  });
});
