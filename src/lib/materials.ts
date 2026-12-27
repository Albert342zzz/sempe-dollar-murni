// Raw material stock: pure calculations, shared by server and client.
// Stock and average price are derived by replaying the ledger in date order.

export const MATERIAL_UNITS = ["kg", "gram", "liter", "ml", "pcs", "pak", "dus"];

export type MaterialCategory = "BAHAN" | "KEMASAN";
export type MovementType = "BELI" | "PAKAI" | "RUSAK" | "OPNAME";

export type Movement = {
  id: number;
  type: MovementType;
  date: string; // YYYY-MM-DD
  qty: number; // >= 0; for OPNAME the counted stock
  totalPrice: number | null;
  brand: string | null;
  supplier: string | null;
  note: string | null;
  productionId?: number | null; // PAKAI made by a production run
  repackId?: number | null; // PAKAI made by packing into another size
};

export type MovementResult = Movement & { delta: number; balance: number };

// The latest priced purchase, with the average price just before it.
export type LastBuy = { date: string; price: number; before: number | null };

export type MaterialState = {
  stock: number;
  avgPrice: number | null; // per unit; null until a price is known
  lastPrice: number | null; // per unit, from the latest priced purchase/opname
  lastBuy: LastBuy | null;
  history: MovementResult[]; // oldest first
  negativeOn: string | null; // first date the stock would drop below zero
  countedSince: string | null; // first purchase or opname; null: stock was never counted
};

export type MaterialStatus = "HABIS" | "MENIPIS" | "AMAN";

const round3 = (n: number) => Math.round(n * 1000) / 1000;

export function replayMovements(movements: Movement[]): MaterialState {
  const sorted = [...movements].sort(
    (a, b) => a.date.localeCompare(b.date) || a.id - b.id
  );
  const history: MovementResult[] = [];
  let stock = 0;
  let avgPrice: number | null = null;
  let lastPrice: number | null = null;
  let lastBuy: LastBuy | null = null;
  let negativeOn: string | null = null;

  for (const m of sorted) {
    const before = stock;
    if (m.type === "BELI") {
      if (m.totalPrice !== null && m.qty > 0) {
        // Stock without a known price is valued at this purchase's price.
        const base: number = avgPrice ?? m.totalPrice / m.qty;
        const held = Math.max(0, before);
        lastPrice = m.totalPrice / m.qty;
        lastBuy = { date: m.date, price: lastPrice, before: avgPrice };
        avgPrice = (held * base + m.totalPrice) / (held + m.qty);
      }
      stock = round3(before + m.qty);
    } else if (m.type === "OPNAME") {
      if (m.totalPrice !== null && m.qty > 0) avgPrice = lastPrice = m.totalPrice / m.qty;
      stock = m.qty;
    } else {
      stock = round3(before - m.qty);
    }
    if (stock < 0 && negativeOn === null) negativeOn = m.date;
    history.push({ ...m, delta: round3(stock - before), balance: stock });
  }

  const countedSince = sorted.find((m) => m.type === "BELI" || m.type === "OPNAME")?.date ?? null;
  return { stock, avgPrice, lastPrice, lastBuy, history, negativeOn, countedSince };
}

// The deepest the stock ever goes below zero, or 0. Packaging can be short
// (see packagingUse), so a change is refused only when it makes this worse.
export const deepestShortage = (movements: Movement[]) => Math.max(0, ...replayMovements(movements).history.map((h) => -h.balance));

export function materialStatus(stock: number, minStock: number): MaterialStatus {
  if (stock <= 0) return "HABIS";
  return stock <= minStock ? "MENIPIS" : "AMAN";
}

// Today's date in Indonesia (WIB) as YYYY-MM-DD, regardless of server timezone.
export function todayWib(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(now);
}

export function isIsoDate(v: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

export function formatQty(n: number): string {
  return n.toLocaleString("id-ID", { maximumFractionDigits: 3 });
}

// ---- packs ("karung", "sak", "dus" ...) --------------------------------------

export const PACK_NAMES = ["karung", "sak", "dus", "pak", "ball", "jerigen", "kaleng", "botol", "rol"];

export type Pack = { name: string; size: number }; // `size` in the material's unit

export function packOf(m: { packName: string; packSize: number | null }): Pack | null {
  return m.packName && m.packSize && m.packSize > 0 ? { name: m.packName, size: m.packSize } : null;
}

const EPS = 1e-6;

// A quantity in packs: "10 karung", "10 karung + 5 kg", or "0,5 karung" when
// it is less than one pack. Null without a pack.
export function formatPacks(qty: number, unit: string, pack: Pack | null): string | null {
  if (!pack || qty <= 0) return null;
  const whole = Math.floor(qty / pack.size + EPS);
  const rest = Math.round((qty - whole * pack.size) * 1000) / 1000;
  if (whole === 0) {
    return `${(qty / pack.size).toLocaleString("id-ID", { maximumFractionDigits: 2 })} ${pack.name}`;
  }
  return rest > EPS ? `${whole} ${pack.name} + ${formatQty(rest)} ${unit}` : `${whole} ${pack.name}`;
}

// Whole packs to buy to get at least `qty`.
export const packsToBuy = (qty: number, pack: Pack) => Math.ceil(qty / pack.size - EPS);

export function formatDay(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

// Maps a Prisma row (Decimal/Date) to the plain shape used everywhere else.
export function toMovement(m: {
  id: number;
  type: MovementType;
  date: Date;
  qty: { toString(): string };
  totalPrice: number | null;
  brand: string | null;
  supplier: string | null;
  note: string | null;
  productionId?: number | null;
  repackId?: number | null;
}): Movement {
  return {
    id: m.id,
    type: m.type,
    date: m.date.toISOString().slice(0, 10),
    qty: Number(m.qty.toString()),
    totalPrice: m.totalPrice,
    brand: m.brand,
    supplier: m.supplier,
    note: m.note,
    productionId: m.productionId ?? null,
    repackId: m.repackId ?? null,
  };
}

// YYYY-MM-DD, `days` before `iso`.
export function daysBefore(iso: string, days: number): string {
  return new Date(Date.parse(`${iso}T00:00:00Z`) - days * 86_400_000)
    .toISOString()
    .slice(0, 10);
}
