"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FiCheckCircle, FiCircle, FiCreditCard, FiEdit2, FiExternalLink, FiSave, FiSearch, FiTrash2, FiX } from "react-icons/fi";
import { formatRupiah } from "@/lib/flavors";
import { AGING_BUCKETS, agingLabel, daysBetween, paidSum } from "@/lib/sales-ledger";
import { maxEntryDate } from "@/lib/sales-month";
import { todayWib } from "@/lib/materials";
import { deleteOpeningDebt, saveOpeningDebt } from "@/app/admin/sales/ledger-actions";
import { inputClass } from "@/components/Admin/MaterialForms";
import { useRequestKey } from "@/components/Admin/use-request-key";
import { buttonClass } from "@/components/Button";
import PaymentForm, { PaymentList, type PaymentView } from "@/components/Admin/PaymentForm";
import StatCard, { StatGrid } from "@/components/Admin/StatCard";
import DatePicker from "@/components/DatePicker";
import Select from "@/components/Select";
import Spinner from "@/components/Spinner";

export type DebtItem = {
  kind: "receipt" | "opening";
  id: number;
  code: string;
  date: string | null;
  customer: string;
  debt: number;
  note: string;
  payments: PaymentView[];
  year: number;
  month: number | null; // receipts: the month page that holds it
};

export type OpeningRow = { id: number; customer: string; date: string | null; amount: number; paid: number; note: string };

type Props = {
  items: DebtItem[];
  year: number;
  years: number[];
  openings: OpeningRow[];
  customers: string[];
  checklist: { carriedCount: number; carriedAmount: number; materials: number; opnamed: number; sheetLinked: boolean };
};

const labelClass = "mb-1 block text-xs font-medium text-ink/60";
const shortDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export default function DebtManager({ items, year, years, openings, customers, checklist }: Props) {
  const router = useRouter();
  const refresh = () => {
    router.refresh();
    setTimeout(() => router.refresh(), 4000); // pick up the background Sheets push status
  };
  const today = maxEntryDate() ?? todayWib();
  const [query, setQuery] = useState("");
  const [payingKey, setPayingKey] = useState<string | null>(null);

  const rows = useMemo(
    () =>
      items
        .map((d) => {
          const paid = paidSum(d.payments);
          return { ...d, key: `${d.kind}-${d.id}`, paid, owed: d.debt - paid, age: d.date ? daysBetween(d.date, today) : null };
        })
        .sort((a, b) => (b.age ?? Infinity) - (a.age ?? Infinity)),
    [items, today]
  );
  const q = query.trim().toLowerCase();
  const shown = q ? rows.filter((d) => d.customer.toLowerCase().includes(q) || d.code.toLowerCase().includes(q)) : rows;

  const total = rows.reduce((s, d) => s + d.owed, 0);
  const old = rows.filter((d) => d.age === null || d.age > 60);
  const shops = new Set(rows.map((d) => d.customer.toLowerCase())).size;
  const openingTotal = openings.reduce((s, o) => s + o.amount, 0);

  return (
    <div className="space-y-6">
      <StatGrid className="md:grid-cols-4">
        <StatCard
          label="Sisa piutang"
          value={formatRupiah(total)}
          sub={rows.length ? `${rows.length} nota · ${shops} toko` : "Semua lunas"}
          tone={total > 0 ? "down" : undefined}
        />
        <StatCard
          label="Lebih dari 60 hari"
          value={formatRupiah(old.reduce((s, d) => s + d.owed, 0))}
          sub={`${old.length} nota`}
          tone={old.length ? "down" : undefined}
        />
        <StatCard label={`Saldo awal ${year}`} value={formatRupiah(openingTotal)} sub={`${openings.length} catatan`} />
        <div className="px-5 py-3 md:rounded-2xl md:border md:border-brown/15 md:bg-cream md:p-5">
          <p className="text-base text-ink/70 md:text-sm md:text-ink/60">Umur piutang</p>
          <ul className="mt-2 space-y-1 text-xs">
            {AGING_BUCKETS.map((b) => {
              const inBucket = rows.filter((d) => d.age !== null && agingLabel(d.age) === b.label);
              return (
                <li key={b.label} className="flex justify-between gap-2">
                  <span className="text-ink/60">{b.label}</span>
                  <span className={`font-medium tabular-nums ${inBucket.length && b.max > 60 ? "text-red-600" : "text-ink"}`}>
                    {formatRupiah(inBucket.reduce((s, d) => s + d.owed, 0))}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      </StatGrid>

      {/* Outstanding list */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold text-ink">Belum lunas</h2>
          {rows.length > 3 && (
            <label className="relative w-full sm:w-64">
              <FiSearch className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink/40" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Cari toko atau ID nota"
                className={`${inputClass} pl-9`}
                aria-label="Cari piutang"
              />
            </label>
          )}
        </div>
        {shown.length === 0 ? (
          <div className="admin-card p-8 text-center text-sm text-ink/50">
            {rows.length ? "Tidak ada yang cocok." : "Tidak ada piutang. Semua nota sudah lunas."}
          </div>
        ) : (
          shown.map((d) => (
            <article key={d.key} className="admin-card p-4">
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <p className="[overflow-wrap:anywhere] font-medium text-ink">{d.customer || "Tanpa nama toko"}</p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink/60">
                    {d.kind === "opening" && <span className="rounded bg-gold/20 px-1.5 py-0.5 font-medium text-brown">Saldo awal</span>}
                    {d.code && <span className="tabular-nums">{d.code}</span>}
                    <span>{d.date ? shortDate(d.date) : "Tanpa tanggal"}</span>
                    {d.age !== null && (
                      <span className={d.age > 60 ? "font-medium text-red-600" : ""}>· {d.age} hari</span>
                    )}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="font-semibold text-rose-700 tabular-nums">{formatRupiah(d.owed)}</p>
                  {d.paid > 0 && <p className="text-xs text-ink/50">dari {formatRupiah(d.debt)}</p>}
                </div>
              </div>
              {d.note && <p className="mt-2 text-xs text-ink/70 [overflow-wrap:anywhere]">{d.note}</p>}
              <div className="mt-2 space-y-2">
                <PaymentList payments={d.payments} onChanged={refresh} />
                {payingKey === d.key ? (
                  <PaymentForm
                    target={d.kind === "receipt" ? { receiptId: d.id } : { openingDebtId: d.id }}
                    remaining={d.owed}
                    minDate={d.date}
                    onCancel={() => setPayingKey(null)}
                    onDone={() => {
                      setPayingKey(null);
                      refresh();
                    }}
                  />
                ) : (
                  <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={() => setPayingKey(d.key)} className={buttonClass({ variant: "secondary", size: "sm", className: "text-olive" })}>
                      <FiCreditCard /> Catat pembayaran
                    </button>
                    {d.kind === "receipt" && d.month && (
                      <Link href={`/admin/sales?y=${d.year}&m=${d.month}`} className={buttonClass({ variant: "secondary", size: "sm" })}>
                        <FiExternalLink /> Lihat nota
                      </Link>
                    )}
                  </div>
                )}
              </div>
            </article>
          ))
        )}
      </section>

      <OpeningSection key={year} year={year} years={years} openings={openings} customers={customers} checklist={checklist} onChanged={refresh} />
    </div>
  );
}

// ---- opening balances + start-of-year checklist ----------------------------

function OpeningSection({
  year,
  years,
  openings,
  customers,
  checklist,
  onChanged,
}: Pick<Props, "year" | "years" | "openings" | "customers" | "checklist"> & { onChanged: () => void }) {
  const router = useRouter();
  const lastDay = `${year - 1}-12-31`;
  const [editingId, setEditingId] = useState<number | null>(null);
  const [customer, setCustomer] = useState("");
  const [date, setDate] = useState(lastDay);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [busyId, setBusyId] = useState<number | null>(null);
  const request = useRequestKey();

  function reset() {
    request.next();
    setEditingId(null);
    setCustomer("");
    setDate(lastDay);
    setAmount("");
    setNote("");
    setError(null);
  }

  function edit(o: OpeningRow) {
    setEditingId(o.id);
    setCustomer(o.customer);
    setDate(o.date ?? lastDay);
    setAmount(String(o.amount));
    setNote(o.note);
    setError(null);
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (pending) return;
    setError(null);
    start(async () => {
      try {
        const res = await saveOpeningDebt({ id: editingId ?? undefined, year, customer, date, amount: Number(amount), note, requestKey: request.key() });
        if (!res.ok) return setError(res.error ?? "Gagal menyimpan.");
        reset();
        onChanged();
      } catch {
        setError("Koneksi bermasalah. Coba lagi.");
      }
    });
  }

  function remove(o: OpeningRow) {
    const extra = o.paid ? ` Pembayaran ${formatRupiah(o.paid)} yang sudah dicatat ikut terhapus.` : "";
    if (!window.confirm(`Hapus saldo awal ${o.customer} ${formatRupiah(o.amount)}?${extra}`)) return;
    setBusyId(o.id);
    start(async () => {
      try {
        const res = await deleteOpeningDebt(o.id);
        if (!res.ok) window.alert(res.error ?? "Gagal menghapus.");
        if (editingId === o.id) reset();
        onChanged();
      } finally {
        setBusyId(null);
      }
    });
  }

  const steps = [
    {
      done: openings.length > 0,
      title: "Saldo awal piutang",
      text: openings.length
        ? `${openings.length} toko, total ${formatRupiah(openings.reduce((s, o) => s + o.amount, 0))}.`
        : `Catat piutang lama yang belum lunas per 31 Desember ${year - 1} dan notanya tidak ada di web.`,
    },
    {
      done: true,
      title: `Nota ${year - 1} yang belum lunas`,
      text: checklist.carriedCount
        ? `${checklist.carriedCount} nota (${formatRupiah(checklist.carriedAmount)}) sudah tercatat di web dan otomatis terbawa. Jangan dicatat lagi sebagai saldo awal.`
        : "Tidak ada nota tahun lalu di web yang masih belum lunas.",
    },
    {
      done: checklist.materials > 0 && checklist.opnamed >= checklist.materials,
      title: "Stok awal bahan",
      text: `${checklist.opnamed} dari ${checklist.materials} bahan sudah diopname per 31 Des ${year - 1} / 1 Jan ${year}.`,
      href: "/admin/materials",
      link: "Buka Bahan Baku",
    },
    {
      done: checklist.sheetLinked,
      title: `Google Sheets ${year}`,
      text: checklist.sheetLinked ? "Sudah terhubung; terisi otomatis." : "Buat file kosong dan hubungkan di halaman Nota.",
      href: `/admin/sales?y=${year}&m=1`,
      link: checklist.sheetLinked ? undefined : "Hubungkan",
    },
  ];

  return (
    <section className="space-y-4 admin-card p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-semibold text-ink">Awal buku {year}</h2>
          <p className="text-sm text-ink/60">Supaya laporan piutang dan stok {year} benar sejak hari pertama.</p>
        </div>
        {years.length > 1 && (
          <Select
            label="Tahun buku"
            value={String(year)}
            onChange={(v) => router.push(`/admin/sales/piutang?y=${v}`)}
            options={years.map((y) => ({ value: String(y), label: String(y) }))}
            className="w-28"
          />
        )}
      </div>

      <ol className="grid gap-2 sm:grid-cols-2">
        {steps.map((s) => (
          <li key={s.title} className="flex gap-3 rounded-xl border border-brown/10 bg-cream-soft/60 p-3">
            {s.done ? <FiCheckCircle className="mt-0.5 shrink-0 text-olive" /> : <FiCircle className="mt-0.5 shrink-0 text-ink/30" />}
            <div className="min-w-0 text-sm">
              <p className="font-medium text-ink">{s.title}</p>
              <p className="text-xs text-ink/60 [overflow-wrap:anywhere]">{s.text}</p>
              {s.href && s.link && (
                <Link href={s.href} className="mt-1 inline-block text-xs font-medium text-terracotta hover:text-brown">
                  {s.link} →
                </Link>
              )}
            </div>
          </li>
        ))}
      </ol>

      <form onSubmit={submit} className="space-y-3 border-t border-brown/10 pt-4">
        <h3 className="text-sm font-semibold text-ink">{editingId ? "Ubah saldo awal" : "Tambah saldo awal piutang"}</h3>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_11rem_10rem_1fr]">
          <label className="block min-w-0">
            <span className={labelClass}>Nama toko / pemilik</span>
            <input
              type="text"
              list="opening-customers"
              required
              maxLength={100}
              value={customer}
              onChange={(e) => setCustomer(e.target.value)}
              placeholder="mis. Toko Mawar - Bu Ani"
              className={inputClass}
            />
            <datalist id="opening-customers">
              {customers.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </label>
          <label className="block min-w-0">
            <span className={labelClass}>Tanggal nota asal</span>
            <DatePicker label="Tanggal nota asal" value={date} onChange={setDate} max={lastDay} minYear={year - 6} maxYear={year - 1} />
          </label>
          <label className="block min-w-0">
            <span className={labelClass}>Sisa yang belum dibayar</span>
            <input
              type="number"
              inputMode="numeric"
              required
              min={1}
              step={1}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0"
              className={inputClass}
            />
          </label>
          <label className="block min-w-0">
            <span className={labelClass}>Keterangan</span>
            <input
              type="text"
              maxLength={200}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="mis. nota lama No. 45"
              className={inputClass}
            />
          </label>
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          {editingId && (
            <button type="button" onClick={reset} disabled={pending} className={buttonClass({ variant: "secondary" })}>
              <FiX /> Batal ubah
            </button>
          )}
          <button type="submit" disabled={pending} className={buttonClass()}>
            {pending && busyId === null ? <Spinner className="h-4 w-4" /> : <FiSave />} {editingId ? "Simpan perubahan" : "Simpan saldo awal"}
          </button>
        </div>
        {error && <p className="text-sm text-terracotta">{error}</p>}
      </form>

      {openings.length > 0 && (
        <ul className="divide-y divide-brown/10 rounded-xl border border-brown/10">
          {openings.map((o) => (
            <li key={o.id} className={`flex items-center gap-3 px-3 py-2.5 ${editingId === o.id ? "bg-terracotta/5" : ""}`}>
              <div className="min-w-0 flex-1">
                <p className="[overflow-wrap:anywhere] text-sm font-medium text-ink">{o.customer}</p>
                <p className="text-xs text-ink/60 [overflow-wrap:anywhere]">
                  {o.date ? shortDate(o.date) : "Tanpa tanggal"}
                  {o.paid > 0 && ` · dibayar ${formatRupiah(o.paid)}`}
                  {o.note && ` · ${o.note}`}
                </p>
              </div>
              <span className="whitespace-nowrap text-sm font-semibold text-ink tabular-nums">{formatRupiah(o.amount)}</span>
              <button type="button" onClick={() => edit(o)} disabled={pending} className="rounded-lg p-1.5 tap text-ink/50 hover:bg-cream-soft hover:text-ink disabled:opacity-40" aria-label={`Ubah saldo awal ${o.customer}`}>
                <FiEdit2 />
              </button>
              <button type="button" onClick={() => remove(o)} disabled={pending} className="rounded-lg p-1.5 tap text-ink/50 hover:bg-red-50 hover:text-red-600 disabled:opacity-40" aria-label={`Hapus saldo awal ${o.customer}`}>
                {busyId === o.id ? <Spinner className="h-4 w-4" /> : <FiTrash2 />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
