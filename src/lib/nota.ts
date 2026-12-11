// Client-safe helpers for entering a sales receipt ("nota"), shared by the
// desktop form and the simple phone screen.

// Same normalisation as customerKey() on the server (lib/sales-customers),
// which can't be imported in the browser.
export const shopKey = (name: string) => name.trim().replace(/\s+/g, " ").slice(0, 100).toLowerCase();

export const itemKey = (flavorId: string, size: string) => `${flavorId}|${size}`;

// One product on the phone form: quantity and price as typed (strings, so a
// field can be empty); touched = price typed by hand, it no longer follows
// the price list or the shop's special price.
export type DraftItem = { qty: string; price: string; touched: boolean };
export type DraftItems = Record<string, DraftItem>;

export type SavedLine = { flavorId: string | null; size: string; qty: number; unitPrice: number };
export type LineInput = { flavorId: string; sizeLabel: string; qty: number; unitPrice: number };

// A saved receipt as phone-form items. Not possible when a line has a flavour
// or size that is no longer in the catalog, or the same product twice (the
// phone form has one row per product); such a receipt is edited on desktop.
export function draftFromLines(lines: SavedLine[], flavorIds: string[], sizes: string[]): DraftItems | null {
  const items: DraftItems = {};
  for (const l of lines) {
    if (!l.flavorId || !flavorIds.includes(l.flavorId) || !sizes.includes(l.size)) return null;
    const k = itemKey(l.flavorId, l.size);
    if (items[k]) return null;
    items[k] = { qty: String(l.qty), price: String(l.unitPrice), touched: true };
  }
  return items;
}

const qtyOf = (i: DraftItem | undefined) => Math.max(0, Math.floor(Number(i?.qty) || 0));
const priceOf = (i: DraftItem | undefined) => Math.max(0, Math.floor(Number(i?.price) || 0));

// The lines to save, in catalog order (flavour, then size), skipping empty ones.
export function linesFromDraft(items: DraftItems, flavorIds: string[], sizes: string[]): LineInput[] {
  const out: LineInput[] = [];
  for (const flavorId of flavorIds) {
    for (const size of sizes) {
      const item = items[itemKey(flavorId, size)];
      const qty = qtyOf(item);
      if (qty > 0) out.push({ flavorId, sizeLabel: size, qty, unitPrice: priceOf(item) });
    }
  }
  return out;
}

export function draftTotals(items: DraftItems): { amount: number; qty: number } {
  let amount = 0;
  let qty = 0;
  for (const item of Object.values(items)) {
    const q = qtyOf(item);
    qty += q;
    amount += q * priceOf(item);
  }
  return { amount, qty };
}

// How the receipt is paid at the sale. The unpaid part becomes piutang.
export type PayMode = "LUNAS" | "BELUM" | "SEBAGIAN";

export function debtFor(mode: PayMode, total: number, paidNow: number): number {
  if (mode === "LUNAS") return 0;
  if (mode === "BELUM") return total;
  return Math.max(0, total - Math.min(total, Math.max(0, Math.floor(paidNow) || 0)));
}

export function payModeOf(debt: number, total: number): PayMode {
  if (debt <= 0) return "LUNAS";
  return debt >= total ? "BELUM" : "SEBAGIAN";
}

// Shop names seen on receipts, most recent first (for quick picking).
export function recentShops(receipts: { customer: string; date: string | null; id: number }[], limit = 6): string[] {
  const latest = new Map<string, { name: string; date: string; id: number }>();
  for (const r of receipts) {
    const name = r.customer.trim();
    if (!name) continue;
    const k = shopKey(name);
    const seen = latest.get(k);
    const date = r.date ?? "";
    if (!seen || date > seen.date || (date === seen.date && r.id > seen.id)) latest.set(k, { name, date, id: r.id });
  }
  return [...latest.values()]
    .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id)
    .slice(0, limit)
    .map((s) => s.name);
}
