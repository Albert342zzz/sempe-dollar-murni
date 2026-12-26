"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FiArchive, FiEdit2, FiPlus, FiRotateCcw, FiSave, FiSliders, FiStar, FiTrash2, FiX } from "react-icons/fi";
import { formatRupiah } from "@/lib/flavors";
import { KIND_LABEL, SOURCE_LABEL, type AccountInfo, type AccountKind, type Flow } from "@/lib/accounts";
import {
  adjustBalance,
  deleteTransaction,
  removeAccount,
  saveAccount,
  saveTransaction,
  setDefaultAccount,
  type AccountResult,
  type TransactionInput,
} from "@/app/admin/accounts/actions";
import { inputClass } from "@/components/Admin/MaterialForms";
import { buttonClass } from "@/components/Button";
import StatCard, { StatGrid } from "@/components/Admin/StatCard";
import DatePicker from "@/components/DatePicker";
import Select from "@/components/Select";
import Spinner from "@/components/Spinner";
import { PILL_ROW, pillClass } from "@/components/Admin/ui/pills";
import MoreActions from "@/components/Admin/ui/MoreActions";

export type AccountCard = AccountInfo & {
  kind: AccountKind;
  archived: boolean;
  note: string;
  balance: number; // now, with every recorded flow
  monthEnd: number;
  monthIn: number;
  monthOut: number;
};
type JournalRow = Flow & { accountId: number };

const labelClass = "mb-1 block text-xs font-medium text-ink/60";
const small = buttonClass({ variant: "secondary", size: "sm", className: "sm:text-xs" });
const LABELS = ["Pemasukan lain", "Modal masuk", "Bunga bank", "Biaya admin bank", "Tarik tunai", "Setor tunai", "Prive"];
const TX_TYPES: { value: TransactionInput["type"]; label: string }[] = [
  { value: "MASUK", label: "Pemasukan" },
  { value: "KELUAR", label: "Pengeluaran" },
  { value: "TRANSFER", label: "Transfer" },
];
const shortDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("id-ID", { day: "numeric", month: "short", timeZone: "UTC" });
const signed = (n: number) => `${n < 0 ? "−" : "+"}${formatRupiah(Math.abs(n))}`;

function useAction() {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (action: () => Promise<AccountResult>, onOk: () => void) => {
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

export default function AccountsBoard({
  accounts,
  journal,
  defaultDate,
  maxDate,
  year,
}: {
  accounts: AccountCard[];
  journal: JournalRow[];
  defaultDate: string;
  maxDate: string | null;
  year: number;
}) {
  const router = useRouter();
  const refresh = () => router.refresh();
  const [panel, setPanel] = useState<{ kind: "account"; id?: number } | { kind: "adjust"; id: number } | { kind: "tx" } | null>(null);
  const [filter, setFilter] = useState("all");
  const [showArchived, setShowArchived] = useState(false);
  const close = () => {
    setPanel(null);
    refresh();
  };

  const active = accounts.filter((a) => !a.archived);
  const archived = accounts.filter((a) => a.archived);
  const nameOf = new Map(accounts.map((a) => [a.id, a.name]));
  const total = active.reduce((s, a) => s + a.balance, 0);
  const monthIn = active.reduce((s, a) => s + a.monthIn, 0);
  const monthOut = active.reduce((s, a) => s + a.monthOut, 0);
  const rows = filter === "all" ? journal : journal.filter((j) => String(j.accountId) === filter);

  return (
    <div className="space-y-6">
      <StatGrid className="md:grid-cols-2 lg:grid-cols-3">
        <StatCard label="Total saldo sekarang" value={formatRupiah(total)} sub={`${active.length} akun`} tone={total < 0 ? "down" : undefined} />
        <StatCard label="Masuk bulan ini" value={formatRupiah(monthIn)} tone="up" />
        <StatCard label="Keluar bulan ini" value={formatRupiah(monthOut)} />
      </StatGrid>

      <div className="flex flex-wrap gap-2 max-md:[&>button]:w-full">
        <button type="button" onClick={() => setPanel({ kind: "tx" })} className={buttonClass()}>
          <FiPlus /> Catat pemasukan / transfer
        </button>
        <button type="button" onClick={() => setPanel({ kind: "account" })} className={buttonClass({ variant: "secondary" })}>
          <FiPlus /> Tambah akun
        </button>
      </div>

      {panel?.kind === "tx" && (
        <TransactionForm accounts={active} defaultDate={defaultDate} maxDate={maxDate} year={year} onCancel={() => setPanel(null)} onDone={close} />
      )}
      {panel?.kind === "account" && !panel.id && <AccountForm onCancel={() => setPanel(null)} onDone={close} defaultDate={defaultDate} year={year} />}

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {[...active, ...(showArchived ? archived : [])].map((a) => (
          <div key={a.id} className={`admin-card p-4 ${a.archived ? "opacity-60" : ""}`}>
            {panel?.kind === "account" && panel.id === a.id ? (
              <AccountForm row={a} onCancel={() => setPanel(null)} onDone={close} defaultDate={defaultDate} year={year} />
            ) : (
              <>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-ink max-md:text-lg">{a.name}</p>
                    <p className="text-xs text-ink/60">
                      {KIND_LABEL[a.kind]}
                      {a.isDefault && " · akun utama"}
                      {a.archived && " · diarsipkan"}
                    </p>
                  </div>
                  {a.isDefault && <FiStar className="mt-1 shrink-0 text-gold" aria-label="Akun utama" />}
                </div>
                <p className={`mt-2 text-2xl font-semibold tabular-nums ${a.balance < 0 ? "text-red-600" : "text-ink"}`}>{formatRupiah(a.balance)}</p>
                <p className="text-xs text-ink/60">
                  Bulan ini +{formatRupiah(a.monthIn)} / −{formatRupiah(a.monthOut)} · akhir bulan {formatRupiah(a.monthEnd)}
                </p>
                <p className="mt-0.5 hidden text-xs text-ink/50 md:block">
                  Saldo awal {formatRupiah(a.openingBalance)} per {shortDate(a.openingDate)} {a.openingDate.slice(0, 4)}
                </p>
                {panel?.kind === "adjust" && panel.id === a.id ? (
                  <AdjustForm account={a} defaultDate={maxDate ?? defaultDate} maxDate={maxDate} year={year} onCancel={() => setPanel(null)} onDone={close} />
                ) : (
                  <AccountActions
                    account={a}
                    onEdit={() => setPanel({ kind: "account", id: a.id })}
                    onAdjust={() => setPanel({ kind: "adjust", id: a.id })}
                    onDone={refresh}
                  />
                )}
              </>
            )}
          </div>
        ))}
      </div>
      {archived.length > 0 && (
        <button type="button" onClick={() => setShowArchived((v) => !v)} className={small}>
          {showArchived ? "Sembunyikan akun arsip" : `Akun diarsipkan (${archived.length})`}
        </button>
      )}

      <section className="admin-card p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold text-ink">Mutasi bulan ini</h2>
          {active.length > 1 && (
            <Select
              label="Akun"
              value={filter}
              onChange={setFilter}
              options={[{ value: "all", label: "Semua akun" }, ...accounts.map((a) => ({ value: String(a.id), label: a.name }))]}
              className="w-full md:w-48"
            />
          )}
        </div>
        {rows.length === 0 ? (
          <p className="text-sm text-ink/60">Belum ada mutasi.</p>
        ) : (
          <ul className="divide-y divide-brown/10 text-sm">
            {rows.map((r, i) => (
              <JournalItem key={`${r.source}-${r.txId ?? ""}-${r.date}-${i}`} row={r} account={active.length > 1 ? nameOf.get(r.accountId) : undefined} onDone={refresh} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function JournalItem({ row, account, onDone }: { row: JournalRow; account?: string; onDone: () => void }) {
  const { pending, error, run } = useAction();
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 max-md:min-h-16">
      <span className="w-14 shrink-0 text-ink/60">{shortDate(row.date)}</span>
      <span className="min-w-0 flex-1">
        <span className="text-ink [overflow-wrap:anywhere] max-md:text-base max-md:font-medium">{row.label}</span>
        <span className="block text-xs text-ink/50">
          {SOURCE_LABEL[row.source]}
          {account && ` · ${account}`}
        </span>
      </span>
      <span className={`font-medium tabular-nums max-md:text-base ${row.amount < 0 ? "text-ink" : "text-olive"}`}>{signed(row.amount)}</span>
      {row.txId ? (
        <button
          type="button"
          disabled={pending}
          aria-label={`Hapus ${row.label}`}
          onClick={() => {
            if (window.confirm(`Hapus "${row.label}" ${formatRupiah(Math.abs(row.amount))}?`)) run(() => deleteTransaction(row.txId!), onDone);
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

function AccountActions({ account, onEdit, onAdjust, onDone }: { account: AccountCard; onEdit: () => void; onAdjust: () => void; onDone: () => void }) {
  const { pending, error, run } = useAction();
  if (account.archived) {
    return (
      <div className="mt-3">
        <button type="button" disabled={pending} onClick={() => run(() => removeAccount(account.id, true), onDone)} className={small}>
          {pending ? <Spinner className="h-4 w-4" /> : <FiRotateCcw />} Pulihkan
        </button>
      </div>
    );
  }
  return (
    <MoreActions label="Atur akun ini" className="mt-2 border-t border-brown/10 pt-1 md:mt-3 md:border-0 md:pt-0">
      <button type="button" onClick={onAdjust} className={small}>
        <FiSliders /> Sesuaikan saldo
      </button>
      <button type="button" onClick={onEdit} className={small}>
        <FiEdit2 /> Ubah
      </button>
      {!account.isDefault && (
        <>
          <button type="button" disabled={pending} onClick={() => run(() => setDefaultAccount(account.id), onDone)} className={small}>
            {pending ? <Spinner className="h-4 w-4" /> : <FiStar />} Jadikan utama
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={() => {
              if (window.confirm(`Hapus akun "${account.name}"? Kalau sudah dipakai, akun hanya diarsipkan.`)) run(() => removeAccount(account.id), onDone);
            }}
            className={`${small} hover:text-red-600`}
          >
            <FiArchive /> Hapus
          </button>
        </>
      )}
      {error && <p className="w-full text-sm text-terracotta">{error}</p>}
    </MoreActions>
  );
}

function AccountForm({
  row,
  defaultDate,
  year,
  onCancel,
  onDone,
}: {
  row?: AccountCard;
  defaultDate: string;
  year: number;
  onCancel: () => void;
  onDone: () => void;
}) {
  const [name, setName] = useState(row?.name ?? "");
  const [kind, setKind] = useState<AccountKind>(row?.kind ?? "BANK");
  const [opening, setOpening] = useState(row ? String(row.openingBalance) : "");
  const [openingDate, setOpeningDate] = useState(row?.openingDate ?? `${defaultDate.slice(0, 4)}-01-01`);
  const [note, setNote] = useState(row?.note ?? "");
  const { pending, error, run } = useAction();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        run(() => saveAccount({ id: row?.id, name, kind, openingBalance: Number(opening) || 0, openingDate, note }), onDone);
      }}
      className="space-y-3 rounded-xl border border-brown/15 bg-cream-soft/60 p-3"
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="block min-w-0">
          <span className={labelClass}>Nama akun</span>
          <input type="text" required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder="mis. BCA usaha" className={inputClass} autoFocus />
        </label>
        <div className="min-w-0">
          <span className={labelClass}>Jenis</span>
          <Select
            label="Jenis akun"
            value={kind}
            onChange={(v) => setKind(v as AccountKind)}
            options={(Object.keys(KIND_LABEL) as AccountKind[]).map((k) => ({ value: k, label: KIND_LABEL[k] }))}
          />
        </div>
        <label className="block min-w-0">
          <span className={labelClass}>Saldo awal (Rp)</span>
          <input
            type="text"
            inputMode="numeric"
            value={opening}
            onChange={(e) => setOpening(e.target.value.replace(/[^\d-]/g, "").replace(/(?!^)-/g, "").slice(0, 13))}
            placeholder="0"
            className={inputClass}
          />
        </label>
        <label className="block min-w-0">
          <span className={labelClass}>Per tanggal</span>
          <DatePicker label="Tanggal saldo awal" value={openingDate} onChange={setOpeningDate} minYear={year - 10} maxYear={year + 1} />
        </label>
        <label className="block min-w-0 sm:col-span-2">
          <span className={labelClass}>Catatan</span>
          <input type="text" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Opsional, jangan isi nomor rekening/PIN" className={inputClass} />
        </label>
      </div>
      <p className="text-xs text-ink/60">Saldo awal = isi akun pada awal tanggal itu. Transaksi sebelum tanggal itu tidak dihitung.</p>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} disabled={pending} className={buttonClass({ variant: "secondary" })}>
          <FiX /> Batal
        </button>
        <button type="submit" disabled={pending} className={buttonClass()}>
          {pending ? <Spinner className="h-4 w-4" /> : <FiSave />} Simpan
        </button>
      </div>
      {error && <p className="text-sm text-terracotta">{error}</p>}
    </form>
  );
}

function AdjustForm({
  account,
  defaultDate,
  maxDate,
  year,
  onCancel,
  onDone,
}: {
  account: AccountCard;
  defaultDate: string;
  maxDate: string | null;
  year: number;
  onCancel: () => void;
  onDone: () => void;
}) {
  const [date, setDate] = useState(defaultDate);
  const [actual, setActual] = useState("");
  const { pending, error, run } = useAction();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        run(() => adjustBalance(account.id, date, Number(actual)), onDone);
      }}
      className="mt-3 space-y-2 rounded-xl border border-gold/40 bg-gold/10 p-3"
    >
      <p className="text-xs text-brown">Isi saldo sebenarnya (hitung uang / cek mutasi bank). Selisihnya dicatat sebagai penyesuaian.</p>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <DatePicker label="Per tanggal" value={date} onChange={setDate} max={maxDate ?? undefined} minYear={year - 5} maxYear={year + 1} />
        <input
          type="text"
          inputMode="numeric"
          required
          value={actual}
          onChange={(e) => setActual(e.target.value.replace(/[^\d-]/g, "").replace(/(?!^)-/g, "").slice(0, 13))}
          placeholder="Saldo sebenarnya"
          aria-label="Saldo sebenarnya"
          className={inputClass}
        />
      </div>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} disabled={pending} className={small}>
          Batal
        </button>
        <button type="submit" disabled={pending || actual === "" || actual === "-"} className={buttonClass({ size: "sm", className: "sm:text-xs" })}>
          {pending ? <Spinner className="h-3.5 w-3.5" /> : <FiSave />} Sesuaikan
        </button>
      </div>
      {error && <p className="text-sm text-terracotta">{error}</p>}
    </form>
  );
}

function TransactionForm({
  accounts,
  defaultDate,
  maxDate,
  year,
  onCancel,
  onDone,
}: {
  accounts: AccountCard[];
  defaultDate: string;
  maxDate: string | null;
  year: number;
  onCancel: () => void;
  onDone: () => void;
}) {
  const main = accounts.find((a) => a.isDefault) ?? accounts[0];
  const [type, setType] = useState<TransactionInput["type"]>("MASUK");
  const [date, setDate] = useState(defaultDate);
  const [accountId, setAccountId] = useState(String(main?.id ?? ""));
  const [toAccountId, setToAccountId] = useState(String(accounts.find((a) => a.id !== main?.id)?.id ?? ""));
  const [amount, setAmount] = useState("");
  const [label, setLabel] = useState("");
  const [note, setNote] = useState("");
  const { pending, error, run } = useAction();
  const options = accounts.map((a) => ({ value: String(a.id), label: a.name }));
  const transfer = type === "TRANSFER";

  if (!accounts.length) return <p className="text-sm text-ink/60">Tambah akun dulu.</p>;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        run(
          () =>
            saveTransaction({
              date,
              type,
              accountId: Number(accountId),
              toAccountId: transfer ? Number(toAccountId) : null,
              amount: Number(amount) || 0,
              label,
              note,
            }),
          onDone,
        );
      }}
      className="space-y-3 admin-card p-4"
    >
      <div className={PILL_ROW}>
        {TX_TYPES.map((t) => (
          <button
            key={t.value}
            type="button"
            aria-pressed={type === t.value}
            disabled={t.value === "TRANSFER" && accounts.length < 2}
            onClick={() => setType(t.value)}
            className={pillClass(type === t.value)}
          >
            {t.label}
          </button>
        ))}
      </div>
      <p className="text-xs text-ink/60">
        {type === "MASUK"
          ? "Uang masuk selain penjualan/pelunasan nota, mis. modal, bunga, pinjaman."
          : type === "KELUAR"
            ? "Uang keluar yang bukan belanja harian (itu di Buku Kas), mis. biaya admin bank, setoran pinjaman."
            : "Pindah uang antar akun, mis. setor tunai ke bank. Tidak mengubah total saldo."}
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="block min-w-0">
          <span className={labelClass}>Tanggal</span>
          <DatePicker label="Tanggal" value={date} onChange={setDate} max={maxDate ?? undefined} minYear={year - 5} maxYear={year + 1} />
        </label>
        <div className="min-w-0">
          <span className={labelClass}>{transfer ? "Dari akun" : "Akun"}</span>
          <Select label={transfer ? "Dari akun" : "Akun"} value={accountId} onChange={setAccountId} options={options} />
        </div>
        {transfer && (
          <div className="min-w-0">
            <span className={labelClass}>Ke akun</span>
            <Select label="Ke akun" value={toAccountId} onChange={setToAccountId} options={options.filter((o) => o.value !== accountId)} />
          </div>
        )}
        <label className="block min-w-0">
          <span className={labelClass}>Jumlah (Rp)</span>
          <input
            type="text"
            inputMode="numeric"
            required
            value={amount}
            onChange={(e) => setAmount(e.target.value.replace(/\D/g, "").slice(0, 10))}
            placeholder="0"
            className={inputClass}
          />
          {Number(amount) > 0 && <span className="mt-1 block text-xs text-ink/50">{formatRupiah(Number(amount))}</span>}
        </label>
        <label className="block min-w-0">
          <span className={labelClass}>Keterangan</span>
          <input type="text" list="cash-tx-labels" maxLength={80} value={label} onChange={(e) => setLabel(e.target.value)} placeholder="mis. Bunga bank" className={inputClass} />
          <datalist id="cash-tx-labels">
            {LABELS.map((l) => (
              <option key={l} value={l} />
            ))}
          </datalist>
        </label>
        <label className={`block min-w-0 ${transfer ? "lg:col-span-3" : "lg:col-span-4"} sm:col-span-2`}>
          <span className={labelClass}>Catatan</span>
          <input type="text" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Opsional" className={inputClass} />
        </label>
      </div>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} disabled={pending} className={buttonClass({ variant: "secondary" })}>
          <FiX /> Batal
        </button>
        <button type="submit" disabled={pending} className={buttonClass()}>
          {pending ? <Spinner className="h-4 w-4" /> : <FiSave />} Simpan
        </button>
      </div>
      {error && <p className="text-sm text-terracotta">{error}</p>}
    </form>
  );
}
