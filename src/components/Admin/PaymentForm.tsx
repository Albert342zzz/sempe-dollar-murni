"use client";

import { useState, useTransition } from "react";
import { FiCheckCircle, FiSave, FiX } from "react-icons/fi";
import { formatRupiah } from "@/lib/flavors";
import { PAYMENT_METHODS } from "@/lib/sales-ledger";
import { maxEntryDate } from "@/lib/sales-month";
import { todayWib } from "@/lib/materials";
import { addPayment, deletePayment } from "@/app/admin/sales/ledger-actions";
import { inputClass } from "@/components/Admin/MaterialForms";
import { buttonClass } from "@/components/Button";
import DatePicker from "@/components/DatePicker";
import Select from "@/components/Select";
import Spinner from "@/components/Spinner";
import { AccountSelect } from "@/components/Admin/AccountPicker";

type Props = {
  target: { receiptId?: number; openingDebtId?: number };
  remaining: number; // still owed
  minDate: string | null; // the receipt's date
  onDone: () => void;
  onCancel: () => void;
};

const labelClass = "mb-1 block text-xs font-medium text-ink/60";

// Record a payment towards what a receipt (or opening balance) still owes.
// Prefilled with the full remaining amount and today's date: one tap for
// "paid in full", or type a smaller amount for an installment.
export default function PaymentForm({ target, remaining, minDate, onDone, onCancel }: Props) {
  const today = maxEntryDate() ?? todayWib();
  const [date, setDate] = useState(minDate && minDate > today ? minDate : today);
  const [amount, setAmount] = useState(String(remaining));
  const [method, setMethod] = useState<string>(PAYMENT_METHODS[0]);
  const [note, setNote] = useState("");
  const [accountId, setAccountId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const year = Number(today.slice(0, 4));
  const value = Number(amount) || 0;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (pending) return;
    setError(null);
    start(async () => {
      try {
        const res = await addPayment({ ...target, date, amount: value, method, note, accountId });
        if (res.ok) onDone();
        else setError(res.error ?? "Gagal menyimpan.");
      } catch {
        setError("Koneksi bermasalah. Coba lagi.");
      }
    });
  }

  return (
    <form onSubmit={submit} className="space-y-3 rounded-xl border border-olive/30 bg-olive/5 p-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="block min-w-0">
          <span className={labelClass}>Tanggal bayar</span>
          <DatePicker
            label="Tanggal bayar"
            value={date}
            onChange={setDate}
            max={maxEntryDate() ?? undefined}
            minYear={Number((minDate ?? today).slice(0, 4))}
            maxYear={Math.max(year, Number((minDate ?? today).slice(0, 4)))}
          />
        </label>
        <label className="block min-w-0">
          <span className={labelClass}>Nominal (sisa {formatRupiah(remaining)})</span>
          <input
            type="number"
            inputMode="numeric"
            required
            min={1}
            max={remaining}
            step={1}
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className={inputClass}
            aria-label="Nominal pembayaran"
          />
        </label>
        <div className="min-w-0">
          <span className={labelClass}>Metode</span>
          <Select label="Metode" value={method} onChange={setMethod} options={PAYMENT_METHODS.map((m) => ({ value: m, label: m }))} />
        </div>
        <label className="block min-w-0">
          <span className={labelClass}>Catatan</span>
          <input type="text" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Opsional" className={inputClass} />
        </label>
        <AccountSelect label="Masuk ke akun" value={accountId} onChange={setAccountId} />
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2">
        <span className="mr-auto text-xs text-ink/60">
          {value >= remaining ? "Nota jadi lunas." : value > 0 ? `Sisa setelah ini ${formatRupiah(remaining - value)}.` : ""}
        </span>
        <button type="button" onClick={onCancel} disabled={pending} className={buttonClass({ variant: "secondary" })}>
          Batal
        </button>
        <button type="submit" disabled={pending} className={buttonClass()}>
          {pending ? <Spinner className="h-4 w-4" /> : <FiSave />} Simpan pembayaran
        </button>
      </div>
      {error && <p className="text-sm text-terracotta">{error}</p>}
    </form>
  );
}

export type PaymentView = { id: number; date: string; amount: number; method: string; note: string };

const shortDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

// Payments already recorded, newest last, each removable (wrong entry).
export function PaymentList({ payments, onChanged }: { payments: PaymentView[]; onChanged: () => void }) {
  const [busy, setBusy] = useState<number | null>(null);
  const [pending, start] = useTransition();
  if (payments.length === 0) return null;

  function remove(p: PaymentView) {
    if (!window.confirm(`Hapus pembayaran ${formatRupiah(p.amount)} tanggal ${shortDate(p.date)}?`)) return;
    setBusy(p.id);
    start(async () => {
      try {
        const res = await deletePayment(p.id);
        if (!res.ok) window.alert(res.error ?? "Gagal menghapus.");
        onChanged();
      } finally {
        setBusy(null);
      }
    });
  }

  return (
    <ul className="space-y-1">
      {payments.map((p) => (
        <li key={p.id} className="flex items-center gap-2 text-xs text-ink/70">
          <FiCheckCircle className="shrink-0 text-olive" />
          <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
            {shortDate(p.date)} · {p.method || "Bayar"}
            {p.note && <span className="text-ink/50"> · {p.note}</span>}
          </span>
          <span className="whitespace-nowrap font-medium text-ink">{formatRupiah(p.amount)}</span>
          <button
            type="button"
            onClick={() => remove(p)}
            disabled={pending}
            className="rounded p-1 text-ink/40 transition hover:bg-red-50 hover:text-red-600 disabled:opacity-40"
            aria-label={`Hapus pembayaran ${formatRupiah(p.amount)}`}
          >
            {busy === p.id ? <Spinner className="h-3.5 w-3.5" /> : <FiX />}
          </button>
        </li>
      ))}
    </ul>
  );
}
