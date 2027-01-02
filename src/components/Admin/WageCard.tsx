"use client";

// "Bayar upah" under the attendance list: who still gets paid for this day, one
// button for the total, and the payment goes into the cash book by itself.

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FiCheck, FiCheckCircle, FiChevronRight } from "react-icons/fi";
import { cancelWages, payWages } from "@/app/admin/attendance/actions";
import { shortDate } from "@/lib/attendance";
import { formatRupiah } from "@/lib/flavors";
import Button from "@/components/Button";
import LinkSpinner from "@/components/LinkSpinner";
import { useRequestKey } from "@/components/Admin/use-request-key";

export type Paid = { expenseId: number; amount: number };
type Person = { id: number; name: string; wage: number | null; paid: Paid | null };

export default function WageCard({
  date,
  today,
  people,
  otherWages,
  ready,
  busy,
}: {
  date: string;
  today: string;
  people: Person[]; // who worked that day
  otherWages: number;
  ready: () => Promise<void>; // the attendance marks are saved
  busy: boolean;
}) {
  const router = useRouter();
  const request = useRequestKey();
  const [skipped, setSkipped] = useState<number[]>([]); // not paid today
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const open = people.filter((p) => !p.paid && p.wage !== null);
  const chosen = open.filter((p) => !skipped.includes(p.id));
  const total = chosen.reduce((s, p) => s + (p.wage ?? 0), 0);
  const noWage = people.filter((p) => !p.paid && p.wage === null);
  const payments = new Map<number, { amount: number; names: string[] }>();
  for (const p of people) {
    if (!p.paid) continue;
    const pay = payments.get(p.paid.expenseId) ?? { amount: 0, names: [] };
    payments.set(p.paid.expenseId, { amount: pay.amount + p.paid.amount, names: [...pay.names, p.name] });
  }

  const run = (action: () => Promise<{ ok: boolean; error?: string }>) => {
    setError(null);
    start(async () => {
      try {
        const res = await action();
        if (res.ok) request.next();
        else setError(res.error ?? "Gagal menyimpan.");
        router.refresh();
      } catch {
        setError("Koneksi bermasalah. Coba lagi.");
      }
    });
  };
  const pay = () =>
    run(async () => {
      await ready();
      return payWages({ from: date, to: date, employeeIds: chosen.map((p) => p.id), date, expected: total, requestKey: request.key() });
    });
  const cancel = (expenseId: number, amount: number) => {
    if (window.confirm(`Batalkan pembayaran upah ${formatRupiah(amount)}? Catatannya di Buku Kas ikut dihapus.`)) run(() => cancelWages(expenseId));
  };

  return (
    <section className="admin-card p-4" aria-labelledby="wage-title">
      <div className="flex items-center justify-between gap-2">
        <h2 id="wage-title" className="text-lg font-semibold text-ink">
          Upah {date === today ? "hari ini" : shortDate(date)}
        </h2>
        <Link href={`/admin/attendance/wages?m=${date.slice(0, 7)}`} className="inline-flex min-h-11 items-center gap-1 rounded-full bg-terracotta/10 px-4 text-base font-semibold text-terracotta transition hover:bg-terracotta/20 md:min-h-9 md:text-sm">
          Rekap upah
          <LinkSpinner className="h-4 w-4">
            <FiChevronRight aria-hidden />
          </LinkSpinner>
        </Link>
      </div>

      {people.length === 0 && <p className="mt-2 text-base text-ink/70 md:text-sm">Tandai dulu siapa yang masuk.</p>}

      {[...payments].map(([id, p]) => (
        <div key={id} className="mt-3 rounded-2xl bg-olive/10 p-3">
          <p className="flex items-start gap-2 text-base font-semibold text-olive">
            <FiCheckCircle className="mt-1 shrink-0" aria-hidden />
            <span>
              Sudah dibayar {formatRupiah(p.amount)}
              <span className="block font-normal text-ink/70 md:text-sm">{p.names.join(", ")}. Sudah masuk Buku Kas.</span>
            </span>
          </p>
          <Button variant="soft" size="sm" className="mt-2" disabled={pending} onClick={() => cancel(id, p.amount)}>
            Batalkan pembayaran
          </Button>
        </div>
      ))}

      {open.length > 0 && (
        <>
          <ul className="mt-2 divide-y divide-brown/10">
            {open.map((p) => {
              const on = !skipped.includes(p.id);
              return (
                <li key={p.id}>
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={on}
                    disabled={pending}
                    onClick={() => setSkipped((ids) => (on ? [...ids, p.id] : ids.filter((id) => id !== p.id)))}
                    className="flex min-h-13 w-full items-center gap-3 py-2 text-left"
                  >
                    <span aria-hidden className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border-2 ${on ? "border-olive bg-olive text-white" : "border-brown/30 bg-white"}`}>
                      {on && <FiCheck />}
                    </span>
                    <span className={`min-w-0 flex-1 text-lg [overflow-wrap:anywhere] md:text-base ${on ? "text-ink" : "text-ink/50"}`}>{p.name}</span>
                    <span className={`shrink-0 text-lg font-semibold tabular-nums md:text-base ${on ? "text-ink" : "text-ink/40 line-through"}`}>{formatRupiah(p.wage ?? 0)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
          {otherWages > 0 && (
            <p className="mt-2 rounded-xl bg-amber-100 p-3 text-base font-medium text-amber-950 md:text-sm">
              Di Buku Kas sudah ada upah {formatRupiah(otherWages)} di tanggal ini. Jangan dibayar dua kali.
            </p>
          )}
          <Button size="lg" className="mt-3" loading={pending} disabled={busy || chosen.length === 0} onClick={pay}>
            {total > 0 ? `Bayar upah ${formatRupiah(total)}` : "Pilih yang dibayar"}
          </Button>
          <p className="mt-2 text-center text-base text-ink/60 md:text-sm">Otomatis tercatat di Buku Kas, {shortDate(date)}.</p>
        </>
      )}

      {noWage.length > 0 && (
        <p className="mt-3 rounded-xl bg-gold/15 p-3 text-base text-brown md:text-sm">
          Gaji per hari {noWage.map((p) => p.name).join(", ")} belum diisi. Ketuk pensil di sebelah namanya.
        </p>
      )}
      {error && (
        <p role="alert" className="mt-3 rounded-xl bg-rose-50 p-3 text-base font-medium text-rose-800">
          {error}
        </p>
      )}
    </section>
  );
}
