// Finished goods stock per flavor × size (client-safe, no prisma).
//
// Stock is a ledger: OPNAME is a count at the start of its day and resets the
// stock; MASUK adds; RUSAK and sales take away; KEMAS_KELUAR / KEMAS_MASUK are
// the two sides of packing into another size. A product is tracked from its
// first movement, so sales from before the web was used don't count.

export type StockMoveType = "MASUK" | "RUSAK" | "OPNAME" | "KEMAS_KELUAR" | "KEMAS_MASUK";
export type StockEntryType = "MASUK" | "RUSAK" | "OPNAME"; // typed in by hand on the stock page
export type StockMove = { date: string; key: string; type: StockMoveType; qty: number };
export type StockSale = { date: string; key: string; qty: number };

export type StockRow = {
  key: string;
  since: string; // first movement
  opening: number;
  masuk: number;
  rusak: number;
  repack: number; // packed into this size − taken out for other sizes
  sold: number;
  adjust: number; // what opnames in the period corrected
  closing: number;
  lastOpname: string | null;
};

// What a movement does to the stock (OPNAME sets it instead).
const SIGN: Record<StockMoveType, 1 | -1 | 0> = { MASUK: 1, KEMAS_MASUK: 1, RUSAK: -1, KEMAS_KELUAR: -1, OPNAME: 0 };

type Book = { since: string; moves: StockMove[]; sales: StockSale[] };

function books(moves: StockMove[], sales: StockSale[]): Map<string, Book> {
  const out = new Map<string, Book>();
  for (const m of [...moves].sort((a, b) => a.date.localeCompare(b.date))) {
    const b = out.get(m.key);
    if (b) b.moves.push(m);
    else out.set(m.key, { since: m.date, moves: [m], sales: [] });
  }
  for (const s of sales) {
    const b = out.get(s.key);
    if (b && s.date >= b.since) b.sales.push(s);
  }
  return out;
}

// Stock at the start of `day` (an opname dated `day` counts).
function stockAt(b: Book, day: string): number {
  if (day < b.since) return 0;
  let base = 0;
  let from = b.since;
  for (const m of b.moves) {
    if (m.type === "OPNAME" && m.date <= day && m.date >= from) {
      base = m.qty;
      from = m.date;
    }
  }
  let qty = base;
  for (const m of b.moves) {
    if (m.date < from || m.date >= day) continue;
    qty += SIGN[m.type] * m.qty;
  }
  for (const s of b.sales) if (s.date >= from && s.date < day) qty -= s.qty;
  return qty;
}

// Movement of every tracked product between `first` (inclusive) and `next`
// (exclusive), e.g. a month: opening at the start of `first`, closing at the
// start of `next`.
export function periodStock(moves: StockMove[], sales: StockSale[], first: string, next: string): Map<string, StockRow> {
  const out = new Map<string, StockRow>();
  for (const [key, b] of books(moves, sales)) {
    if (b.since >= next) continue;
    const inPeriod = (d: string) => d >= first && d < next;
    const opening = stockAt(b, first);
    const closing = stockAt(b, next);
    const sum = (type: StockMoveType) => b.moves.filter((m) => m.type === type && inPeriod(m.date)).reduce((s, m) => s + m.qty, 0);
    const masuk = sum("MASUK");
    const rusak = sum("RUSAK");
    const repack = sum("KEMAS_MASUK") - sum("KEMAS_KELUAR");
    const sold = b.sales.filter((s) => inPeriod(s.date)).reduce((s, x) => s + x.qty, 0);
    const opnames = b.moves.filter((m) => m.type === "OPNAME" && m.date <= next).map((m) => m.date);
    out.set(key, {
      key,
      since: b.since,
      opening,
      masuk,
      rusak,
      repack,
      sold,
      adjust: closing - (opening + masuk - rusak + repack - sold),
      closing,
      lastOpname: opnames.length ? opnames[opnames.length - 1] : null,
    });
  }
  return out;
}

// Value of the stock at the start of `day` (negative stock counts as none).
export function stockValue(moves: StockMove[], sales: StockSale[], day: string, unitValue: (key: string) => number | undefined) {
  let value = 0;
  let unvalued = 0;
  for (const [key, b] of books(moves, sales)) {
    const qty = Math.max(0, stockAt(b, day));
    if (!qty) continue;
    const v = unitValue(key);
    if (v === undefined) unvalued += qty;
    else value += qty * v;
  }
  return { value, unvalued };
}
