// Piutang bookkeeping rules, shared by the web, the Google Sheets export and tests.
//
// A receipt (or an opening balance) starts with what was left unpaid at the
// sale ("piutang awal"). Payments are recorded one by one; what is still owed
// is always piutang awal minus the payments, never typed over.

export const PAYMENT_METHODS = ["Tunai", "Transfer", "QRIS", "Giro/Cek", "Lainnya"] as const;

export type PaymentLike = { date: string; amount: number };

export const paidSum = (payments: { amount: number }[]) => payments.reduce((s, p) => s + p.amount, 0);

export const remainingDebt = (debt: number, payments: { amount: number }[]) => Math.max(0, debt - paidSum(payments));

export type DebtStatus = "Lunas" | "Dicicil" | "Belum lunas";

export function debtStatus(debt: number, paid: number): DebtStatus {
  if (debt <= 0 || paid >= debt) return "Lunas";
  return paid > 0 ? "Dicicil" : "Belum lunas";
}

// The day the last needed payment came in, or null while something is owed.
// Paid at the sale (no piutang) is "paid on the receipt date".
export function paidOffOn(debt: number, payments: PaymentLike[], receiptDate: string | null): string | null {
  if (debt <= 0) return receiptDate;
  let paid = 0;
  for (const p of [...payments].sort((a, b) => a.date.localeCompare(b.date))) {
    paid += p.amount;
    if (paid >= debt) return p.date;
  }
  return null;
}

export function daysBetween(fromIso: string, toIso: string): number {
  return Math.max(0, Math.round((Date.parse(`${toIso}T00:00:00Z`) - Date.parse(`${fromIso}T00:00:00Z`)) / 86_400_000));
}

// Age groups for "umur piutang", the usual way to spot slow payers.
export const AGING_BUCKETS = [
  { max: 30, label: "0–30 hari" },
  { max: 60, label: "31–60 hari" },
  { max: 90, label: "61–90 hari" },
  { max: Infinity, label: "> 90 hari" },
] as const;

export const agingLabel = (days: number) => AGING_BUCKETS.find((b) => days <= b.max)!.label;

// Rules for a new payment; returns an error message or null.
export function checkPayment(p: { amount: number; date: string }, remaining: number, earliest: string | null, latest: string | null): string | null {
  if (!Number.isInteger(p.amount) || p.amount < 1) return "Nominal pembayaran harus angka bulat lebih dari 0.";
  if (p.amount > remaining) return `Nominal melebihi sisa piutang (${remaining.toLocaleString("id-ID")}).`;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(p.date) || Number.isNaN(Date.parse(p.date))) return "Tanggal pembayaran tidak valid.";
  if (earliest && p.date < earliest) return "Tanggal pembayaran tidak boleh sebelum tanggal nota.";
  if (latest && p.date > latest) return "Tanggal pembayaran tidak boleh melewati hari ini.";
  return null;
}

// "ID Nota": year-month-sequence, e.g. 2027-01-003.
export const receiptCode = (year: number, month: number, seq: number) =>
  `${year}-${String(month).padStart(2, "0")}-${String(seq).padStart(3, "0")}`;

// Next free sequence after the codes already used in the month.
export function nextReceiptSeq(codes: string[], year: number, month: number): number {
  const prefix = receiptCode(year, month, 0).slice(0, 8); // "2027-01-"
  let max = 0;
  for (const c of codes) {
    if (!c.startsWith(prefix)) continue;
    const n = Number(c.slice(prefix.length));
    if (Number.isInteger(n) && n > max) max = n;
  }
  return max + 1;
}

// Opening balances get their own IDs so they can't clash with receipts.
export const openingCode = (id: number) => `SA-${id}`;
