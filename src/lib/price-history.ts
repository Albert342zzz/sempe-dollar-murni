// History of selling prices: what changed between two versions of a price
// list, and how one save is shown. Pure, shared by the server and the page.

export type PriceRow = { flavorId: string; sizeId: number; price: number };
export type PriceDiff = { flavorId: string; sizeId: number; oldPrice: number | null; newPrice: number | null };

export type PriceListKind = "UMUM" | "GOLONGAN" | "TOKO";
export type PriceLogRow = {
  id: number;
  changedAt: string; // ISO
  kind: PriceListKind;
  listName: string;
  flavorId: string;
  flavorName: string;
  sizeLabel: string;
  oldPrice: number | null;
  newPrice: number | null;
};

const keyOf = (r: { flavorId: string; sizeId: number }) => `${r.flavorId}|${r.sizeId}`;

// Rp 0 on the general list means "not filled in", the same as no price. In a
// group or shop list no price means "follows the list above it".
export function diffPrices(before: PriceRow[], after: PriceRow[], kind: PriceListKind): PriceDiff[] {
  const value = (p: number | undefined) => (p === undefined || (kind === "UMUM" && p === 0) ? null : p);
  const was = new Map(before.map((r) => [keyOf(r), r]));
  const now = new Map(after.map((r) => [keyOf(r), r]));
  return [...new Set([...was.keys(), ...now.keys()])].flatMap((k) => {
    const { flavorId, sizeId } = (now.get(k) ?? was.get(k))!;
    const oldPrice = value(was.get(k)?.price);
    const newPrice = value(now.get(k)?.price);
    return oldPrice === newPrice ? [] : [{ flavorId, sizeId, oldPrice, newPrice }];
  });
}

export type PriceSave = { key: string; date: string; kind: PriceListKind; listName: string; rows: PriceLogRow[]; up: number; down: number; other: number };

const wibDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" });

// Everything changed in one save is one entry, newest first.
export function groupSaves(rows: PriceLogRow[]): PriceSave[] {
  const out = new Map<string, PriceSave>();
  for (const r of [...rows].sort((a, b) => b.changedAt.localeCompare(a.changedAt) || a.id - b.id)) {
    const key = `${r.changedAt}|${r.kind}|${r.listName}`;
    const save = out.get(key) ?? { key, date: wibDay.format(new Date(r.changedAt)), kind: r.kind, listName: r.listName, rows: [], up: 0, down: 0, other: 0 };
    save.rows.push(r);
    if (r.oldPrice === null || r.newPrice === null) save.other++;
    else if (r.newPrice > r.oldPrice) save.up++;
    else save.down++;
    out.set(key, save);
  }
  return [...out.values()];
}

// "3 harga naik, 1 turun"
export function saveSummary(s: Pick<PriceSave, "up" | "down" | "other">): string {
  const parts = [s.up && `${s.up} naik`, s.down && `${s.down} turun`, s.other && `${s.other} diisi atau dikosongkan`].filter(Boolean);
  return parts.join(", ").replace(" ", " harga ");
}

// "Rp 0" never appears: an empty side says what it means for that list.
export const emptyPrice = (kind: PriceListKind) => (kind === "UMUM" ? "belum ada" : "ikut umum");
