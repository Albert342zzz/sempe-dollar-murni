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

// The sizes to pick from on the phone: every size of the catalog, also while it
// has no price yet (a size that disappears looks like lost data). Packagings
// that are only sold, like "FBM", show up once they are used: priced or picked.
export function sizeTabs(sizes: string[], catalogSizes: string[], used: (size: string) => boolean): string[] {
  const tabs = sizes.filter((s) => catalogSizes.includes(s) || used(s));
  return tabs.length ? tabs : sizes;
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

// A shop's latest receipt (from the last few months), to repeat its order.
export type ShopLast = {
  name: string;
  date: string | null;
  total: number;
  lines: { flavorId: string | null; size: string; qty: number }[];
};

export type ShopEntry = { name: string; last: ShopLast | null };

// The shops to pick from: those with a recent order first (latest first), then
// the rest of the customer list. With a search text, only the matching ones.
export function shopList(lasts: ShopLast[], customers: string[], query: string, limit = 12): ShopEntry[] {
  const q = shopKey(query);
  const seen = new Set<string>();
  const out: ShopEntry[] = [];
  const add = (name: string, last: ShopLast | null) => {
    const k = shopKey(name);
    if (!k || seen.has(k)) return;
    seen.add(k);
    if (q && !k.includes(q)) return;
    out.push({ name: name.trim(), last });
  };
  const sorted = [...lasts].sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));
  for (const l of sorted) add(l.name, l);
  for (const c of customers) add(c, null);
  return out.slice(0, limit);
}

// Initials for the round badge in front of a shop name: "Toko Sari Rasa" -> "SR".
export function initials(name: string): string {
  const words = name
    .replace(/^(toko|tk\.?|warung|wr\.?)\s+/i, "")
    .split(/\s+/)
    .map((w) => w.replace(/[^a-z0-9]/gi, ""))
    .filter(Boolean);
  return words.slice(0, 2).map((w) => w[0].toUpperCase()).join("") || "?";
}

// A WhatsApp number (62…) found in a shop's contact text, or null.
export function waPhone(contact: string): string | null {
  const m = contact.replace(/[\s().-]/g, "").match(/(?:\+?62|0)(8\d{7,11})(?!\d)/);
  return m ? `62${m[1]}` : null;
}

export const longDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export const rupiahText = (n: number) => `Rp ${Math.round(n).toLocaleString("id-ID")}`;

// How a receipt stands: paid at the sale, then debt payments since.
export function payStatus(total: number, debt: number, paidLater = 0): string {
  if (debt <= 0) return "Lunas";
  const owed = Math.max(0, debt - paidLater);
  if (owed === 0) return "Lunas (utang sudah dibayar)";
  const paid = total - owed;
  return paid > 0 ? `Sudah dibayar ${rupiahText(paid)}, sisa utang ${rupiahText(owed)}` : `Belum dibayar, utang ${rupiahText(owed)}`;
}

// What a receipt said when its form was opened. If it says something else by
// the time it is saved, another admin changed it in between.
export const receiptStamp = (r: {
  date: string | null;
  customer: string;
  note: string;
  debt: number;
  lines: { flavor: string; size: string; qty: number; unitPrice: number }[];
}) => JSON.stringify([r.date, r.customer, r.note, r.debt, r.lines.map((l) => [l.flavor, l.size, l.qty, l.unitPrice])]);

export type ReceiptForText = {
  date: string | null;
  customer: string;
  lines: { name: string; size: string; qty: number; unitPrice: number }[];
  debt: number;
  paidLater?: number;
  note?: string;
};

// The receipt as a WhatsApp message (*bold* is WhatsApp's own markup).
export function receiptText(r: ReceiptForText): string {
  const total = r.lines.reduce((s, l) => s + l.qty * l.unitPrice, 0);
  const out = ["*SEMPE DOLLAR MURNI*", "Nota penjualan"];
  if (r.date) out.push(`Tanggal: ${longDate(r.date)}`);
  if (r.customer.trim()) out.push(`Toko: ${r.customer.trim()}`);
  out.push("");
  for (const l of r.lines) out.push(`${l.name} ${l.size}`, `   ${l.qty} x ${rupiahText(l.unitPrice)} = ${rupiahText(l.qty * l.unitPrice)}`);
  out.push("--------------------", `*Total: ${rupiahText(total)}*`, payStatus(total, r.debt, r.paidLater ?? 0));
  if (r.note?.trim()) out.push(`Catatan: ${r.note.trim()}`);
  out.push("", "Terima kasih.");
  return out.join("\n");
}

export const waLink = (phone: string | null, text: string) => `https://wa.me/${phone ?? ""}?text=${encodeURIComponent(text)}`;

// Same receipt entered twice? Among the shop's receipts of that day, one with
// exactly the same total (the check in saveReceipt asks before saving).
export function findTwinReceipt<T extends { records: { amount: number }[] }>(sameDay: T[], total: number): T | null {
  return sameDay.find((r) => r.records.reduce((s, l) => s + l.amount, 0) === total) ?? null;
}

export function duplicateQuestion(code: string, customer: string, total: number): string {
  const which = code ? `Nota ${code}` : "Sebuah nota";
  const shop = customer.trim() || "pembeli tanpa nama";
  return `${which} untuk ${shop} di tanggal ini dengan total ${rupiahText(total)} sudah tercatat. Simpan lagi sebagai nota baru?`;
}
