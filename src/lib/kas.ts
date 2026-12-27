// "Kas": all the money of the business as one number (client-safe, no prisma).
//
// Kas = the opening balance + money in − money out since the opening date.
// Cash, bank and e-wallet are deliberately not told apart: it keeps daily
// recording simple. Money in and out comes from the rest of the app (sales
// that were paid, debt payments, material purchases, the cash book) and from
// the few entries made on the Kas page itself.

export type FlowSource = "sale" | "payment" | "in" | "purchase" | "expense" | "out";
export const SOURCE_LABEL: Record<FlowSource, string> = {
  sale: "Penjualan",
  payment: "Pelunasan piutang",
  in: "Pemasukan lain",
  purchase: "Beli bahan",
  expense: "Buku Kas",
  out: "Pengeluaran lain",
};
export const IN_SOURCES = ["sale", "payment", "in"] as const satisfies readonly FlowSource[];
export const OUT_SOURCES = ["purchase", "expense", "out"] as const satisfies readonly FlowSource[];

export type Flow = {
  date: string;
  amount: number; // + in, − out
  source: FlowSource;
  label: string;
  txId?: number; // entered on the Kas page, can be deleted there
};

// The money there was at the start of `date`; earlier flows are not counted.
export type KasOpening = { balance: number; date: string };

// Kas at the end of `until` (everything recorded if null). null when there is
// no opening balance yet, or `until` is before it.
export function kasAt(opening: KasOpening | null, flows: Flow[], until: string | null = null): number | null {
  if (!opening || (until !== null && until < opening.date)) return null;
  return flows.reduce((sum, f) => (f.date < opening.date || (until !== null && f.date > until) ? sum : sum + f.amount), opening.balance);
}

export type KasPeriod = {
  start: number | null; // kas before the first flow of the period
  in: number;
  out: number; // positive
  end: number | null;
  bySource: Record<FlowSource, number>; // all positive
  flows: Flow[]; // newest first
};

// One period (dates inclusive): start + in − out = end.
export function kasPeriod(opening: KasOpening | null, flows: Flow[], first: string, last: string): KasPeriod {
  const bySource: KasPeriod["bySource"] = { sale: 0, payment: 0, in: 0, purchase: 0, expense: 0, out: 0 };
  const inside = flows.filter((f) => f.date >= first && f.date <= last && (!opening || f.date >= opening.date));
  for (const f of inside) bySource[f.source] += Math.abs(f.amount);
  const total = (sources: readonly FlowSource[]) => sources.reduce((s, k) => s + bySource[k], 0);
  const moneyIn = total(IN_SOURCES);
  const moneyOut = total(OUT_SOURCES);
  const end = kasAt(opening, flows, last);
  return {
    start: end === null ? null : end - moneyIn + moneyOut,
    in: moneyIn,
    out: moneyOut,
    end,
    bySource,
    flows: inside.sort((a, b) => b.date.localeCompare(a.date) || b.amount - a.amount),
  };
}
