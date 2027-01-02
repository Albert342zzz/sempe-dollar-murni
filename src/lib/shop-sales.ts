// Sales per shop ("Omset per Toko"). Pure; the queries are in shop-sales-data.

export type ShopSale = {
  shopId: number | null; // null: a receipt without a shop name, or sales without a receipt
  shop: string;
  receiptId: number | null;
  year: number;
  month: number;
  qty: number;
  amount: number;
};

export type ShopTotal = { shopId: number | null; shop: string; receipts: number; qty: number; amount: number };

export const NO_SHOP = "Tanpa nama toko";

// Largest first; what has no shop name always comes last.
export function rankShops(sales: ShopSale[]): ShopTotal[] {
  const totals = new Map<number | null, ShopTotal & { ids: Set<number> }>();
  for (const s of sales) {
    let t = totals.get(s.shopId);
    if (!t) totals.set(s.shopId, (t = { shopId: s.shopId, shop: s.shop, receipts: 0, qty: 0, amount: 0, ids: new Set() }));
    if (s.receiptId !== null) t.ids.add(s.receiptId);
    t.qty += s.qty;
    t.amount += s.amount;
  }
  return [...totals.values()]
    .map(({ ids, ...t }) => ({ ...t, receipts: ids.size }))
    .sort((a, b) => Number(a.shopId === null) - Number(b.shopId === null) || b.amount - a.amount || a.shop.localeCompare(b.shop));
}

// Twelve amounts, January first.
export function monthlyAmounts(sales: ShopSale[], year: number): number[] {
  const out = Array.from({ length: 12 }, () => 0);
  for (const s of sales) if (s.year === year) out[s.month - 1] += s.amount;
  return out;
}

export const sumAmount = (rows: { amount: number }[]) => rows.reduce((s, r) => s + r.amount, 0);

// "34%" of the total; small shares don't become 0%.
export function share(amount: number, total: number): string {
  if (total <= 0 || amount <= 0) return "0%";
  const p = (amount / total) * 100;
  return p < 1 ? "<1%" : `${Math.round(p)}%`;
}
