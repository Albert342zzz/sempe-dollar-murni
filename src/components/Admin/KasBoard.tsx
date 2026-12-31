"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FiChevronRight, FiEdit2, FiPlus, FiSave, FiSliders, FiTrash2, FiX } from "react-icons/fi";
import { formatRupiah } from "@/lib/flavors";
import { SOURCE_LABEL, type Flow, type FlowSource, type KasOpening, type KasPeriod } from "@/lib/kas";
import { adjustKas, deleteTransaction, saveOpening, saveTransaction, type KasResult, type TransactionInput } from "@/app/admin/accounts/actions";
import { inputClass } from "@/components/Admin/MaterialForms";
import { useRequestKey } from "@/components/Admin/use-request-key";
import { buttonClass, textLink } from "@/components/Button";
import StatCard, { StatGrid } from "@/components/Admin/StatCard";
import DatePicker from "@/components/DatePicker";
import LinkSpinner from "@/components/LinkSpinner";
import Spinner from "@/components/Spinner";
import { PILL_ROW, pillClass } from "@/components/Admin/ui/pills";
import MoreActions from "@/components/Admin/ui/MoreActions";

const labelClass = "mb-1 block text-xs font-medium text-ink/60";
const small = buttonClass({ variant: "secondary", size: "sm", className: "sm:text-xs" });
const LABELS = ["Pemasukan lain", "Modal masuk", "Pinjaman masuk", "Bayar pinjaman", "Diambil pemilik", "Biaya admin bank"];
const TX_TYPES: { value: TransactionInput["type"]; label: string }[] = [
  { value: "MASUK", label: "Uang masuk" },
  { value: "KELUAR", label: "Uang keluar" },
];
const day = (iso: string, year = false) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("id-ID", { day: "numeric", month: "short", ...(year ? { year: "numeric" as const } : {}), timeZone: "UTC" });
const signed = (n: number) => `${n < 0 ? "−" : "+"}${formatRupiah(Math.abs(n))}`;
// Whole rupiah, may be negative.
const moneyText = (v: string) => v.replace(/[^\d-]/g, "").replace(/(?!^)-/g, "").slice(0, 13);
const isMoney = (v: string) => /^-?\d+$/.test(v);

function useAction() {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (action: () => Promise<KasResult>, onOk: () => void) => {
    setError(null);
    start(async () => {
      try {
        const res = await action();
        if (res.ok) onOk();
        else setError(res.error ?? "Gagal menyimpan.");
      } catch {
        setError("Koneksi bermasalah. Coba lagi.");
      }
    });
  };
  return { pending, error, run };
}

type Dates = { defaultDate: string; maxDate: string | null; year: number };
type FormProps = Dates & { onCancel?: () => void; onDone: () => void };

export default function KasBoard({ opening, now, month, ...dates }: Dates & { opening: KasOpening | null; now: number | null; month: KasPeriod }) {
  const router = useRouter();
  const [panel, setPanel] = useState<"tx" | "adjust" | "opening" | null>(null);
  const form: FormProps = {
    ...dates,
    onCancel: () => setPanel(null),
    onDone: () => {
      setPanel(null);
      router.refresh();
    },
  };

  return (
    <div className="space-y-6">
      {now === null ? (
        <section className="admin-card space-y-3 p-4">
          <h2 className="text-lg font-semibold text-ink">Isi saldo awal dulu</h2>
          <p className="text-base text-ink/70 md:text-sm">Jumlahkan semua uang usaha: di laci, di bank, dan di dompet digital. Cukup satu angka.</p>
          <OpeningForm {...form} opening={null} onCancel={undefined} />
        </section>
      ) : (
        <StatGrid className="md:grid-cols-3">
          <StatCard label="Kas sekarang" value={formatRupiah(now)} tone={now < 0 ? "down" : undefined} />
          <StatCard label="Masuk bulan ini" value={formatRupiah(month.in)} tone="up" />
          <StatCard label="Keluar bulan ini" value={formatRupiah(month.out)} />
        </StatGrid>
      )}

      <MonthSum month={month} />

      {opening && (
        <>
          <div className="flex flex-wrap items-start gap-2 max-md:flex-col max-md:items-stretch">
            <button type="button" onClick={() => setPanel("tx")} className={buttonClass()}>
              <FiPlus /> Catat uang lain
            </button>
            <MoreActions label="Cocokkan atau ubah saldo awal" className="md:self-center">
              <button type="button" onClick={() => setPanel("adjust")} className={small}>
                <FiSliders /> Cocokkan Kas
              </button>
              <button type="button" onClick={() => setPanel("opening")} className={small}>
                <FiEdit2 /> Ubah saldo awal
              </button>
              <p className="text-sm text-ink/60 md:text-xs">
                Saldo awal {formatRupiah(opening.balance)} per {day(opening.date, true)}
              </p>
            </MoreActions>
          </div>
          {panel && (
            <section className="admin-card p-4">
              {panel === "tx" && <TransactionForm {...form} />}
              {panel === "adjust" && <AdjustForm {...form} />}
              {panel === "opening" && <OpeningForm {...form} opening={opening} />}
            </section>
          )}
        </>
      )}

      <section className="admin-card p-4">
        <h2 className="mb-3 font-semibold text-ink max-md:text-lg">Uang masuk dan keluar bulan ini</h2>
        {month.flows.length === 0 ? (
          <p className="text-base text-ink/60 md:text-sm">Belum ada.</p>
        ) : (
          <ul className="divide-y divide-brown/10 text-sm">
            {month.flows.map((f, i) => (
              <FlowItem key={`${f.source}-${f.txId ?? ""}-${f.date}-${i}`} flow={f} onDone={() => router.refresh()} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

// ---- the month as one sum: start + in − out = end --------------------------------

const LINES: { source: FlowSource; label: string; sign: 1 | -1; href?: string; always?: boolean }[] = [
  { source: "sale", label: "Penjualan dibayar", sign: 1, href: "/admin/sales", always: true },
  { source: "payment", label: "Pelunasan piutang", sign: 1, href: "/admin/sales/piutang" },
  { source: "in", label: "Pemasukan lain", sign: 1 },
  { source: "purchase", label: "Beli bahan", sign: -1, href: "/admin/materials", always: true },
  { source: "expense", label: "Pengeluaran (Buku Kas)", sign: -1, href: "/admin/cashbook", always: true },
  { source: "out", label: "Pengeluaran lain", sign: -1 },
];

function MonthSum({ month }: { month: KasPeriod }) {
  const row = "flex min-h-11 flex-wrap items-center justify-between gap-x-3 py-1.5 md:min-h-9";
  return (
    <section className="admin-card p-4 md:max-w-xl">
      <h2 className="mb-1 font-semibold text-ink max-md:text-lg">Hitungan bulan ini</h2>
      <dl className="divide-y divide-brown/10 text-base md:text-sm">
        {month.start !== null && (
          <div className={row}>
            <dt className="text-ink/70">Kas awal</dt>
            <dd className="text-ink tabular-nums">{formatRupiah(month.start)}</dd>
          </div>
        )}
        {LINES.filter((l) => l.always || month.bySource[l.source] > 0).map((l) => (
          <div key={l.source} className={row}>
            <dt className="text-ink/70">
              {l.href ? (
                <Link href={l.href} className="inline-flex min-h-11 items-center gap-1 font-medium text-ink hover:text-terracotta md:min-h-0">
                  {l.label}
                  <LinkSpinner className="h-4 w-4">
                    <FiChevronRight aria-hidden className="text-terracotta" />
                  </LinkSpinner>
                </Link>
              ) : (
                l.label
              )}
            </dt>
            <dd className={`font-medium tabular-nums ${l.sign > 0 ? "text-olive" : "text-ink"}`}>
              {month.bySource[l.source] === 0 ? formatRupiah(0) : signed(l.sign * month.bySource[l.source])}
            </dd>
          </div>
        ))}
        {month.end !== null && (
          <div className={`${row} font-semibold`}>
            <dt className="text-ink">Sisa jadi Kas</dt>
            <dd className={`text-lg tabular-nums ${month.end < 0 ? "text-red-600" : "text-ink"}`}>{formatRupiah(month.end)}</dd>
          </div>
        )}
      </dl>
      <p className="mt-2 text-sm text-ink/60 md:text-xs">
        Kas adalah uang yang ada, bukan untung. Untung ada di{" "}
        <Link href="/admin/profit" className={textLink}>
          Laba Rugi
        </Link>
        .
      </p>
    </section>
  );
}

function FlowItem({ flow, onDone }: { flow: Flow; onDone: () => void }) {
  const { pending, error, run } = useAction();
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 max-md:min-h-16">
      <span className="w-14 shrink-0 text-ink/60">{day(flow.date)}</span>
      <span className="min-w-0 flex-1">
        <span className="text-ink [overflow-wrap:anywhere] max-md:text-base max-md:font-medium">{flow.label}</span>
        <span className="block text-xs text-ink/50">{SOURCE_LABEL[flow.source]}</span>
      </span>
      <span className={`font-medium tabular-nums max-md:text-base ${flow.amount < 0 ? "text-ink" : "text-olive"}`}>{signed(flow.amount)}</span>
      {flow.txId ? (
        <button
          type="button"
          disabled={pending}
          aria-label={`Hapus ${flow.label}`}
          onClick={() => {
            if (window.confirm(`Hapus "${flow.label}" ${formatRupiah(Math.abs(flow.amount))}?`)) run(() => deleteTransaction(flow.txId!), onDone);
          }}
          className="rounded-lg p-1.5 tap text-ink/40 transition hover:bg-cream-soft hover:text-red-600"
        >
          {pending ? <Spinner className="h-4 w-4" /> : <FiTrash2 />}
        </button>
      ) : (
        <span className="w-7 max-md:hidden" aria-hidden />
      )}
      {error && <p className="w-full text-sm text-terracotta">{error}</p>}
    </li>
  );
}

// ---- forms -------------------------------------------------------------------------

function FormButtons({ pending, disabled, error, onCancel }: { pending: boolean; disabled?: boolean; error: string | null; onCancel?: () => void }) {
  return (
    <>
      <div className="flex justify-end gap-2">
        {onCancel && (
          <button type="button" onClick={onCancel} disabled={pending} className={buttonClass({ variant: "secondary" })}>
            <FiX /> Batal
          </button>
        )}
        <button type="submit" disabled={pending || disabled} className={buttonClass()}>
          {pending ? <Spinner className="h-4 w-4" /> : <FiSave />} Simpan
        </button>
      </div>
      {error && <p className="text-sm text-terracotta">{error}</p>}
    </>
  );
}

function MoneyField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="block min-w-0">
      <span className={labelClass}>{label}</span>
      <input type="text" inputMode="numeric" required value={value} onChange={(e) => onChange(moneyText(e.target.value))} placeholder="0" className={inputClass} />
      {isMoney(value) && Number(value) !== 0 && <span className="mt-1 block text-xs text-ink/60">{formatRupiah(Number(value))}</span>}
    </label>
  );
}

function OpeningForm({ opening, defaultDate, year, onCancel, onDone }: FormProps & { opening: KasOpening | null }) {
  const [balance, setBalance] = useState(opening ? String(opening.balance) : "");
  const [date, setDate] = useState(opening?.date ?? `${defaultDate.slice(0, 4)}-01-01`);
  const { pending, error, run } = useAction();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        run(() => saveOpening(Number(balance), date), onDone);
      }}
      className="space-y-3"
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <MoneyField label="Saldo awal (Rp)" value={balance} onChange={setBalance} />
        <div className="min-w-0">
          <span className={labelClass}>Per tanggal</span>
          <DatePicker label="Tanggal saldo awal" value={date} onChange={setDate} minYear={year - 10} maxYear={year + 1} />
        </div>
      </div>
      <p className="text-sm text-ink/60 md:text-xs">Uang yang ada di awal tanggal itu. Catatan sebelum tanggal itu tidak dihitung.</p>
      <FormButtons pending={pending} disabled={!isMoney(balance)} error={error} onCancel={onCancel} />
    </form>
  );
}

function AdjustForm({ defaultDate, maxDate, year, onCancel, onDone }: FormProps) {
  const [date, setDate] = useState(maxDate ?? defaultDate);
  const [actual, setActual] = useState("");
  const { pending, error, run } = useAction();
  const request = useRequestKey();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        run(() => adjustKas(date, Number(actual), request.key()), onDone);
      }}
      className="space-y-3"
    >
      <p className="text-base text-ink/70 md:text-sm">Hitung semua uang usaha yang benar-benar ada (laci, bank, dompet digital). Selisihnya dicatat otomatis.</p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <MoneyField label="Uang yang ada (Rp)" value={actual} onChange={setActual} />
        <div className="min-w-0">
          <span className={labelClass}>Per tanggal</span>
          <DatePicker label="Per tanggal" value={date} onChange={setDate} max={maxDate ?? undefined} minYear={year - 5} maxYear={year + 1} />
        </div>
      </div>
      <FormButtons pending={pending} disabled={!isMoney(actual)} error={error} onCancel={onCancel} />
    </form>
  );
}

function TransactionForm({ defaultDate, maxDate, year, onCancel, onDone }: FormProps) {
  const [type, setType] = useState<TransactionInput["type"]>("MASUK");
  const [date, setDate] = useState(defaultDate);
  const [amount, setAmount] = useState("");
  const [label, setLabel] = useState("");
  const [note, setNote] = useState("");
  const { pending, error, run } = useAction();
  const request = useRequestKey();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        run(() => saveTransaction({ date, type, amount: Number(amount), label, note, requestKey: request.key() }), onDone);
      }}
      className="space-y-3"
    >
      <div className={PILL_ROW}>
        {TX_TYPES.map((t) => (
          <button key={t.value} type="button" aria-pressed={type === t.value} onClick={() => setType(t.value)} className={pillClass(type === t.value)}>
            {t.label}
          </button>
        ))}
      </div>
      <p className="text-sm text-ink/60 md:text-xs">
        {type === "MASUK"
          ? "Uang masuk selain dari penjualan, misalnya modal atau pinjaman."
          : "Uang keluar selain belanja harian (itu di Buku Kas), misalnya bayar pinjaman atau diambil pemilik."}
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MoneyField label="Jumlah (Rp)" value={amount} onChange={(v) => setAmount(v.replace("-", "").slice(0, 10))} />
        <div className="min-w-0">
          <span className={labelClass}>Tanggal</span>
          <DatePicker label="Tanggal" value={date} onChange={setDate} max={maxDate ?? undefined} minYear={year - 5} maxYear={year + 1} />
        </div>
        <label className="block min-w-0">
          <span className={labelClass}>Keterangan</span>
          <input type="text" list="kas-labels" maxLength={80} value={label} onChange={(e) => setLabel(e.target.value)} placeholder="mis. Modal masuk" className={inputClass} />
          <datalist id="kas-labels">
            {LABELS.map((l) => (
              <option key={l} value={l} />
            ))}
          </datalist>
        </label>
        <label className="block min-w-0">
          <span className={labelClass}>Catatan</span>
          <input type="text" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Opsional" className={inputClass} />
        </label>
      </div>
      <FormButtons pending={pending} disabled={!Number(amount)} error={error} onCancel={onCancel} />
    </form>
  );
}
