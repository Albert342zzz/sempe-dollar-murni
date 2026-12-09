// Finished goods stock per flavor × size (client-safe, no prisma).
//
// Stock is a ledger: OPNAME is a count at the start of its day and resets the
// stock; MASUK adds; RUSAK and sales take away. A product is tracked from its
// first movement, so sales from before the web was used don't count.

export type StockMoveType = "MASUK" | "RUSAK" | "OPNAME";
export type StockMove = { date: string; key: string; type: StockMoveType; qty: number };
export type StockSale = { date: string; key: string; qty: number };

export type StockRow = {
  key: string;
  since: string; // first movement
  opening: number;
  masuk: number;
  rusak: number;
  sold: number;
  adjust: number; // what opnames in the period corrected
  closing: number;
  lastOpname: string | null;
};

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
    if (m.type === "MASUK") qty += m.qty;
    else if (m.type === "RUSAK") qty -= m.qty;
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
    const masuk = b.moves.filter((m) => m.type === "MASUK" && inPeriod(m.date)).reduce((s, m) => s + m.qty, 0);
    const rusak = b.moves.filter((m) => m.type === "RUSAK" && inPeriod(m.date)).reduce((s, m) => s + m.qty, 0);
    const sold = b.sales.filter((s) => inPeriod(s.date)).reduce((s, x) => s + x.qty, 0);
    const opnames = b.moves.filter((m) => m.type === "OPNAME" && m.date <= next).map((m) => m.date);
    out.set(key, {
      key,
      since: b.since,
      opening,
      masuk,
      rusak,
      sold,
      adjust: closing - (opening + masuk - rusak - sold),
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
