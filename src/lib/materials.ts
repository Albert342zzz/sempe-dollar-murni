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
};

export type MovementResult = Movement & { delta: number; balance: number };

export type MaterialState = {
  stock: number;
  avgPrice: number | null; // per unit; null until a price is known
  history: MovementResult[]; // oldest first
  negativeOn: string | null; // first date the stock would drop below zero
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
  let negativeOn: string | null = null;

  for (const m of sorted) {
    const before = stock;
    if (m.type === "BELI") {
      if (m.totalPrice !== null && m.qty > 0) {
        // Stock without a known price is valued at this purchase's price.
        const base: number = avgPrice ?? m.totalPrice / m.qty;
        const held = Math.max(0, before);
        avgPrice = (held * base + m.totalPrice) / (held + m.qty);
      }
      stock = round3(before + m.qty);
    } else if (m.type === "OPNAME") {
      if (m.totalPrice !== null && m.qty > 0) avgPrice = m.totalPrice / m.qty;
      stock = m.qty;
    } else {
      stock = round3(before - m.qty);
    }
    if (stock < 0 && negativeOn === null) negativeOn = m.date;
    history.push({ ...m, delta: round3(stock - before), balance: stock });
  }

  return { stock, avgPrice, history, negativeOn };
}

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
  };
}
