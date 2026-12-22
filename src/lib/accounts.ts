// Cash & bank accounts (client-safe, no prisma).
//
// A balance is the opening balance plus every flow on or after the opening
// date. Flows come from the rest of the app (money received at a sale, debt
// payments, cash book spending, material purchases) and from manual
// transactions. Entries without an account belong to the default account.

export type AccountKind = "KAS" | "BANK" | "EWALLET" | "LAINNYA";
export const KIND_LABEL: Record<AccountKind, string> = { KAS: "Kas tunai", BANK: "Bank", EWALLET: "E-wallet", LAINNYA: "Lainnya" };

export type FlowSource = "sale" | "payment" | "expense" | "purchase" | "in" | "out" | "transfer";
export const SOURCE_LABEL: Record<FlowSource, string> = {
  sale: "Penjualan",
  payment: "Pelunasan piutang",
  expense: "Buku Kas",
  purchase: "Beli bahan",
  in: "Pemasukan",
  out: "Pengeluaran",
  transfer: "Transfer",
};

export type Flow = {
  date: string;
  accountId: number | null; // null: the default account
  amount: number; // + in, − out
  source: FlowSource;
  label: string;
  txId?: number; // manual transaction, can be edited
};

export type AccountInfo = { id: number; name: string; openingBalance: number; openingDate: string; isDefault: boolean };

export const accountOf = (f: Flow, defaultId: number | null) => f.accountId ?? defaultId;

// Balance of each account at the end of `until` (inclusive; all flows if null).
export function balances(accounts: AccountInfo[], flows: Flow[], until: string | null = null): Map<number, number> {
  const defaultId = accounts.find((a) => a.isDefault)?.id ?? null;
  const out = new Map(accounts.map((a) => [a.id, until !== null && until < a.openingDate ? 0 : a.openingBalance]));
  const opening = new Map(accounts.map((a) => [a.id, a.openingDate]));
  for (const f of flows) {
    const id = accountOf(f, defaultId);
    if (id === null || !out.has(id)) continue;
    if (f.date < opening.get(id)! || (until !== null && f.date > until)) continue;
    out.set(id, out.get(id)! + f.amount);
  }
  return out;
}

// Money in and out of each account between two dates (inclusive), counting
// only flows on or after the account's opening date.
export function periodFlows(accounts: AccountInfo[], flows: Flow[], first: string, last: string) {
  const defaultId = accounts.find((a) => a.isDefault)?.id ?? null;
  const opening = new Map(accounts.map((a) => [a.id, a.openingDate]));
  const out = new Map(accounts.map((a) => [a.id, { in: 0, out: 0, flows: [] as Flow[] }]));
  for (const f of flows) {
    const id = accountOf(f, defaultId);
    const row = id === null ? undefined : out.get(id);
    if (!row || f.date < first || f.date > last || f.date < opening.get(id!)!) continue;
    if (f.amount >= 0) row.in += f.amount;
    else row.out -= f.amount;
    row.flows.push(f);
  }
  for (const r of out.values()) r.flows.sort((a, b) => b.date.localeCompare(a.date));
  return out;
}
