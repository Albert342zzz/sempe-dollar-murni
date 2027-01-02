"use client";

import { useMemo, useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FiChevronLeft, FiChevronRight, FiCreditCard, FiEdit2, FiFileText, FiPlus, FiSave, FiTrash2, FiX } from "react-icons/fi";
import { formatRupiah } from "@/lib/flavors";
import { MONTH_NAMES, monthLabel } from "@/lib/months";
import {
  ALLOW_FUTURE_ENTRY,
  currentYearMonth,
  defaultEntryDate,
  isDateInMonth,
  isFutureMonth,
  isValidYearMonth,
  maxEntryDate,
  monthOf,
  shiftMonth,
} from "@/lib/sales-month";
import { deleteReceipt, saveReceipt } from "@/app/admin/sales/actions";
import { receiptStamp, shopKey } from "@/lib/nota";
import PaymentForm, { PaymentList, type PaymentView } from "@/components/Admin/PaymentForm";
import { inputClass } from "@/components/Admin/MaterialForms";
import { useRequestKey } from "@/components/Admin/use-request-key";
import { buttonClass } from "@/components/Button";
import InvoiceButton from "@/components/Admin/invoice/InvoiceButton";
import Spinner from "@/components/Spinner";
import Select from "@/components/Select";
import StatCard, { StatGrid } from "@/components/Admin/StatCard";
import DatePicker from "@/components/DatePicker";
import PriceTag from "@/components/Admin/PriceTag";
import { priceTag, type ShopTags } from "@/lib/price-tiers";

export type ReceiptLine = {
  id: number;
  flavor: string;
  flavorId: string | null;
  size: string;
  qty: number;
  unitPrice: number;
  amount: number;
};

export type Receipt = {
  id: number;
  no: number;
  code: string; // "ID Nota"
  date: string | null;
  customer: string;
  note: string; // "Keterangan"
  debt: number; // "Piutang awal": left unpaid at the sale
  payments: PaymentView[]; // paid towards it since
  lines: ReceiptLine[];
};

const paidOf = (r: Receipt) => r.payments.reduce((s, p) => s + p.amount, 0);
const owedOf = (r: Receipt) => Math.max(0, r.debt - paidOf(r));

type Props = {
  year: number;
  month: number;
  receipts: Receipt[];
  looseLines: ReceiptLine[]; // older uploads without receipts
  flavors: { id: string; name: string }[];
  sizes: string[];
  prices: Record<string, number>; // "flavorId|size" -> price
  customers: string[];
  customerPrices: Record<string, Record<string, number>>; // shop key -> "flavorId|size" -> price (group + special)
  priceNotes?: Record<string, string>; // shop key -> "Pakai harga Kulakan"
  shopTags?: Record<string, ShopTags>; // shop key -> which prices get a tag
  reportId: number | null;
  extraReports: number;
  sheetPanel?: ReactNode; // Google Sheets sync, rendered under the totals
  autoSync?: boolean; // the year has a linked sheet that is updated after each change
  initialDate?: string; // date picked before switching to this month
  shopPhones?: Record<string, string>; // shop key -> WhatsApp number (62…), for invoices
};

// A line being edited in the form (strings so inputs can be empty).
type DraftLine = { key: number; flavorId: string; size: string; qty: string; price: string; priceTouched: boolean };

const labelClass = "mb-1 block text-xs font-medium text-ink/60";

function dayLabel(iso: string) {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  });
}

const sum = (items: { amount: number }[]) => items.reduce((s, x) => s + x.amount, 0);

let nextKey = 1;

export default function SalesEntryManager(props: Props) {
  const { year, month, receipts, looseLines, flavors, sizes, prices, customers, customerPrices, reportId, extraReports, sheetPanel, autoSync, initialDate, shopPhones } =
    props;
  const ym = { year, month };
  const router = useRouter();
  // The sheet is updated in the background after a save; refresh once more so
  // "Terakhir dikirim" (or an error) shows up without reloading.
  const refreshAfterSync = () => {
    router.refresh();
    if (autoSync) setTimeout(() => router.refresh(), 4000);
  };
  const thisYear = currentYearMonth().year;
  const years = ALLOW_FUTURE_ENTRY
    ? Array.from({ length: 7 }, (_, i) => thisYear + 1 - i)
    : Array.from({ length: 6 }, (_, i) => thisYear - i);
  const canGoNext = ALLOW_FUTURE_ENTRY || !isFutureMonth(shiftMonth(ym, 1));
  const now = currentYearMonth();
  // Without future entry, the current year only lists months up to now.
  const monthOptions = MONTH_NAMES.map((name, i) => ({ value: String(i + 1), label: name })).filter(
    (_, i) => ALLOW_FUTURE_ENTRY || !isFutureMonth({ year, month: i + 1 })
  );
  const clampToNow = (target: { year: number; month: number }) =>
    !ALLOW_FUTURE_ENTRY && isFutureMonth(target) ? now : target;
  const maxDate = maxEntryDate() ?? undefined;

  const shopPrices = (name: string) => customerPrices[shopKey(name)];
  // The shop's own prices (special, else its price group's) win over the list.
  const priceOf = (flavorId: string, size: string, shop = customer) => {
    const k = `${flavorId}|${size}`;
    return shopPrices(shop)?.[k] ?? prices[k] ?? 0;
  };
  const tagOf = (flavorId: string | null, size: string, price: number, shop: string) =>
    flavorId ? priceTag(`${flavorId}|${size}`, price, props.shopTags?.[shopKey(shop)]) : null;
  const newLine = (flavorId = flavors[0]?.id ?? "", size = sizes[0] ?? ""): DraftLine => ({
    key: nextKey++,
    flavorId,
    size,
    qty: "",
    price: String(priceOf(flavorId, size)),
    priceTouched: false,
  });

  const [editingId, setEditingId] = useState<number | null>(null);
  const [seen, setSeen] = useState(""); // the receipt as it was when editing began
  const [date, setDate] = useState(() => initialDate ?? defaultEntryDate(ym));
  const [customer, setCustomer] = useState("");
  const special = shopPrices(customer);
  const priceNote = (props.priceNotes ?? {})[shopKey(customer)];
  const [note, setNote] = useState("");
  // Piutang: off = paid in full. While on, the amount follows the receipt
  // total until it is typed by hand (partial payment).
  const [unpaid, setUnpaid] = useState(false);
  const [debtText, setDebtText] = useState("");
  const [debtTouched, setDebtTouched] = useState(false);
  const [lines, setLines] = useState<DraftLine[]>(() => [newLine()]);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [busyId, setBusyId] = useState<number | null>(null);
  const [payingId, setPayingId] = useState<number | null>(null);
  const request = useRequestKey();

  // A date picked in another month opens that month, keeping the date.
  function pickDate(value: string) {
    const target = value ? monthOf(value) : null;
    // Ignore half-typed years ("0202") and edits of an existing receipt.
    const switchMonth =
      target && !editingId && !isDateInMonth(value, ym) && isValidYearMonth(target.year, target.month) && (!maxDate || value <= maxDate);
    if (switchMonth) goTo(target, value);
    else setDate(value);
  }

  function goTo(target: { year: number; month: number }, day?: string) {
    router.push(`/admin/sales?y=${target.year}&m=${target.month}${day ? `&d=${day}` : ""}`);
  }

  function updateLine(key: number, patch: Partial<DraftLine>) {
    setLines((ls) =>
      ls.map((l) => {
        if (l.key !== key) return l;
        const next = { ...l, ...patch };
        // Product changed: follow the price list unless the price was typed by hand.
        if ((patch.flavorId || patch.size) && !next.priceTouched) next.price = String(priceOf(next.flavorId, next.size));
        return next;
      })
    );
  }

  // Another shop: lines still on the automatic price follow that shop's prices.
  function changeCustomer(value: string) {
    setCustomer(value);
    setLines((ls) => ls.map((l) => (l.priceTouched ? l : { ...l, price: String(priceOf(l.flavorId, l.size, value)) })));
  }

  function addLine() {
    const prev = lines[lines.length - 1];
    setLines((ls) => [...ls, newLine(flavors[0]?.id ?? "", prev?.size ?? sizes[0] ?? "")]);
  }

  function resetForm() {
    request.next();
    setEditingId(null);
    setCustomer("");
    setNote("");
    setUnpaid(false);
    setDebtText("");
    setDebtTouched(false);
    setLines([newLine()]);
    setError(null);
  }

  function startEdit(r: Receipt) {
    setEditingId(r.id);
    setSeen(receiptStamp(r));
    setDate(r.date ?? defaultEntryDate(ym));
    setCustomer(r.customer);
    setNote(r.note);
    setUnpaid(r.debt > 0);
    setDebtText(r.debt > 0 ? String(r.debt) : "");
    setDebtTouched(r.debt > 0);
    setLines(
      r.lines.map((l) => ({
        key: nextKey++,
        flavorId: l.flavorId ?? flavors[0]?.id ?? "",
        size: sizes.includes(l.size) ? l.size : sizes[0] ?? "",
        qty: String(l.qty),
        price: String(l.unitPrice),
        priceTouched: true,
      }))
    );
    setError(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function submit(ev: React.FormEvent) {
    ev.preventDefault();
    if (pending) return;
    send(false);
  }

  // allowDuplicate: the admin confirmed it is a second receipt, not the same one twice.
  function send(allowDuplicate: boolean) {
    setError(null);
    start(async () => {
      try {
        const res = await saveReceipt({
          allowDuplicate,
          id: editingId ?? undefined,
          ...(editingId ? { seen } : {}),
          year,
          month,
          date,
          customer,
          note,
          debt: debtAmount,
          lines: lines.map((l) => ({ flavorId: l.flavorId, sizeLabel: l.size, qty: Number(l.qty), unitPrice: Number(l.price) })),
          requestKey: request.key(),
        });
        if (!res.ok && res.duplicate) {
          if (window.confirm(res.error)) send(true);
          return;
        }
        if (!res.ok) {
          setError(res.error ?? "Gagal menyimpan.");
          return;
        }
        resetForm();
        refreshAfterSync();
      } catch {
        setError("Koneksi bermasalah. Coba lagi.");
      }
    });
  }

  function remove(r: Receipt) {
    const name = r.customer || "tanpa nama";
    if (!window.confirm(`Hapus nota No. ${r.no} (${name}, ${formatRupiah(sum(r.lines))})?`)) return;
    setBusyId(r.id);
    start(async () => {
      try {
        const res = await deleteReceipt(r.id);
        if (!res.ok) window.alert(res.error ?? "Gagal menghapus.");
        if (editingId === r.id) resetForm();
        refreshAfterSync();
      } finally {
        setBusyId(null);
      }
    });
  }

  const allLines = useMemo(() => [...receipts.flatMap((r) => r.lines), ...looseLines], [receipts, looseLines]);
  const totals = {
    amount: sum(allLines),
    qty: allLines.reduce((s, l) => s + l.qty, 0),
    receipts: receipts.length,
    owed: receipts.reduce((s, r) => s + owedOf(r), 0),
    unpaid: receipts.filter((r) => owedOf(r) > 0).length,
  };

  // Newest day first; receipts without a date last.
  const groups = useMemo(() => {
    const map = new Map<string, Receipt[]>();
    for (const r of receipts) map.set(r.date ?? "", [...(map.get(r.date ?? "") ?? []), r]);
    return [...map.entries()].sort(([a], [b]) => (a === "" ? 1 : b === "" ? -1 : b.localeCompare(a)));
  }, [receipts]);

  const draftTotal = lines.reduce((s, l) => s + (Number(l.qty) || 0) * (Number(l.price) || 0), 0);
  const debtAmount = !unpaid ? 0 : debtTouched ? Number(debtText) || 0 : draftTotal;
  const editing = receipts.find((r) => r.id === editingId);
  const editingPaid = editing ? paidOf(editing) : 0;

  return (
    <div className="space-y-6">
      {/* Month picker */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex w-full items-center gap-2 sm:w-auto">
          <button type="button" onClick={() => goTo(shiftMonth(ym, -1))} className={buttonClass({ variant: "secondary", size: "sm", className: "min-h-11 shrink-0 sm:min-h-11" })} aria-label="Bulan sebelumnya">
            <FiChevronLeft />
          </button>
          <Select
            label="Bulan"
            value={String(month)}
            onChange={(v) => goTo({ year, month: Number(v) })}
            options={monthOptions}
            className="flex-1 sm:w-44 sm:flex-none"
          />
          <Select
            label="Tahun"
            value={String(year)}
            onChange={(v) => goTo(clampToNow({ year: Number(v), month }))}
            options={years.map((y) => ({ value: String(y), label: String(y) }))}
            className="w-28 shrink-0"
          />
          <button type="button" onClick={() => goTo(shiftMonth(ym, 1))} disabled={!canGoNext} className={buttonClass({ variant: "secondary", size: "sm", className: "min-h-11 shrink-0 sm:min-h-11" })} aria-label="Bulan berikutnya">
            <FiChevronRight />
          </button>
        </div>
        {reportId && (
          <Link href={`/admin/reports/${reportId}`} className={buttonClass({ variant: "secondary", className: "sm:ml-auto" })}>
            <FiFileText /> Lihat laporan
          </Link>
        )}
      </div>

      {extraReports > 0 && (
        <p className="rounded-xl border border-gold/40 bg-gold/10 px-4 py-3 text-sm text-brown">
          Bulan ini punya {extraReports + 1} laporan terpisah (dari unggahan lama). Nota baru masuk ke laporan terbaru.
          Hapus laporan yang dobel di menu Laporan supaya total tidak terhitung dua kali.
        </p>
      )}

      {/* Totals */}
      {/* On a phone the total gets its own row; the counts share the next one. */}
      <StatGrid className="md:grid-cols-4">
        <StatCard label="Total penjualan" value={formatRupiah(totals.amount)} />
        <StatCard label="Terjual" value={`${totals.qty.toLocaleString("id-ID")} pcs`} />
        <StatCard label="Nota" value={`${totals.receipts} nota`} />
        <StatCard
          label="Sisa piutang"
          value={formatRupiah(totals.owed)}
          sub={totals.unpaid ? `${totals.unpaid} nota belum lunas` : "Semua lunas"}
          tone={totals.owed > 0 ? "down" : undefined}
        />
      </StatGrid>

      {sheetPanel}

      {/* Receipt form */}
      <form onSubmit={submit} className="admin-card p-4 sm:p-5">
        <div className="mb-4 flex items-center justify-between gap-2">
          <h2 className="font-semibold text-ink">
            {editing ? `Ubah nota ${editing.code || `No. ${editing.no}`}` : `Nota baru · ${monthLabel(month, year)}`}
          </h2>
          {editingId && (
            <button type="button" onClick={resetForm} className="inline-flex items-center gap-1 text-sm text-ink/60 hover:text-ink">
              <FiX /> Batal ubah
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[12rem_1fr]">
          <label className="block">
            <span className={labelClass}>Tanggal</span>
            <DatePicker label="Tanggal" value={date} onChange={pickDate} max={maxDate} minYear={years[years.length - 1]} maxYear={years[0]} />
          </label>
          <label className="block">
            <span className={labelClass}>Nama toko / pemilik</span>
            <input
              type="text"
              list="sales-customers"
              maxLength={100}
              value={customer}
              onChange={(e) => changeCustomer(e.target.value)}
              placeholder="mis. Toko Mawar - Bu Ani"
              className={inputClass}
            />
            <datalist id="sales-customers">
              {customers.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
            {special && priceNote && <span className="mt-1 block text-xs text-brown">{priceNote}.</span>}
          </label>
        </div>

        {/* Lines */}
        <div className="mt-4 space-y-3">
          <div className="hidden grid-cols-[1fr_1fr_6rem_8rem_8rem_2.5rem] gap-2 px-1 text-xs font-medium text-ink/60 lg:grid">
            <span>Rasa</span>
            <span>Ukuran</span>
            <span>Jumlah</span>
            <span>Harga satuan</span>
            <span className="text-right">Subtotal</span>
            <span />
          </div>
          {lines.map((l, i) => {
            const subtotal = (Number(l.qty) || 0) * (Number(l.price) || 0);
            return (
              <div key={l.key} className="grid grid-cols-2 gap-2 rounded-xl border border-brown/10 bg-cream-soft/60 p-3 lg:grid-cols-[1fr_1fr_6rem_8rem_8rem_2.5rem] lg:items-center lg:border-0 lg:bg-transparent lg:p-0">
                <div>
                  <span className={`${labelClass} lg:sr-only`} aria-hidden>Rasa</span>
                  <Select
                    label="Rasa"
                    value={l.flavorId}
                    onChange={(v) => updateLine(l.key, { flavorId: v })}
                    options={flavors.map((f) => ({ value: f.id, label: f.name }))}
                  />
                </div>
                <div>
                  <span className={`${labelClass} lg:sr-only`} aria-hidden>Ukuran</span>
                  <Select
                    label="Ukuran"
                    value={l.size}
                    onChange={(v) => updateLine(l.key, { size: v })}
                    options={sizes.map((s) => {
                      const price = priceOf(l.flavorId, s);
                      return { value: s, label: s, hint: price ? formatRupiah(price) : undefined };
                    })}
                  />
                </div>
                <label className="block">
                  <span className={`${labelClass} lg:sr-only`}>Jumlah</span>
                  <input
                    type="number"
                    inputMode="numeric"
                    required
                    min={1}
                    step={1}
                    value={l.qty}
                    onChange={(e) => updateLine(l.key, { qty: e.target.value })}
                    placeholder="0"
                    className={inputClass}
                    autoFocus={i > 0 && i === lines.length - 1 && l.qty === ""}
                  />
                </label>
                <label className="block">
                  <span className={`${labelClass} lg:sr-only`}>Harga satuan</span>
                  <input
                    type="number"
                    inputMode="numeric"
                    required
                    min={0}
                    step={1}
                    value={l.price}
                    onChange={(e) => updateLine(l.key, { price: e.target.value, priceTouched: true })}
                    className={inputClass}
                  />
                  <PriceTag text={tagOf(l.flavorId, l.size, Number(l.price), customer)} />
                </label>
                <div className="col-span-2 flex items-center justify-between gap-2 lg:col-span-2 lg:grid lg:grid-cols-[8rem_2.5rem] lg:gap-2">
                  <span className="text-sm text-ink/60 lg:text-right">
                    <span className="lg:hidden">Subtotal </span>
                    <span className="font-medium text-ink">{formatRupiah(subtotal)}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}
                    disabled={lines.length === 1}
                    className="rounded-lg p-2 tap text-ink/50 transition hover:bg-red-50 hover:text-red-600 disabled:invisible"
                    aria-label={`Hapus baris ${i + 1}`}
                  >
                    <FiX />
                  </button>
                </div>
              </div>
            );
          })}
          <button type="button" onClick={addLine} className={buttonClass({ variant: "secondary" })}>
            <FiPlus /> Tambah rasa
          </button>
        </div>

        {/* Keterangan + Piutang, like the owner's sheet */}
        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-[1fr_16rem]">
          <label className="block">
            <span className={labelClass}>Keterangan</span>
            <input
              type="text"
              maxLength={200}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Opsional, mis. titip jual, diantar kurir"
              className={inputClass}
            />
          </label>
          <div>
            <span className={labelClass}>Pembayaran</span>
            <div className="flex min-h-11 items-center gap-2">
              <button
                type="button"
                role="switch"
                aria-checked={unpaid}
                onClick={() => {
                  setUnpaid((u) => !u);
                  setDebtTouched(false);
                  setDebtText("");
                }}
                className={`flex min-h-11 shrink-0 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm transition ${
                  unpaid ? "border-rose-300 bg-rose-50 text-rose-700" : "border-brown/20 bg-cream-soft text-ink/70 hover:border-brown/40"
                }`}
              >
                <span className={`relative h-5 w-9 rounded-full transition ${unpaid ? "bg-rose-500" : "bg-brown/25"}`}>
                  <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${unpaid ? "left-4.5" : "left-0.5"}`} />
                </span>
                {unpaid ? "Belum lunas" : "Lunas"}
              </button>
              {unpaid && (
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={draftTotal}
                  step={1}
                  aria-label="Nominal piutang"
                  title="Yang belum dibayar saat transaksi"
                  value={debtTouched ? debtText : String(draftTotal)}
                  onChange={(e) => {
                    setDebtTouched(true);
                    setDebtText(e.target.value);
                  }}
                  className={inputClass}
                />
              )}
            </div>
          </div>
        </div>

        {editingPaid > 0 && (
          <p className="mt-2 text-xs text-ink/60">
            Sudah ada pembayaran piutang {formatRupiah(editingPaid)} untuk nota ini; piutang awal tidak bisa lebih kecil dari itu.
          </p>
        )}

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-brown/10 pt-4">
          <p className="text-sm text-ink/60">
            Total nota <span className="text-base font-semibold text-ink">{formatRupiah(draftTotal)}</span>
            {debtAmount > 0 && <span className="ml-2 text-rose-700">· piutang {formatRupiah(debtAmount)}</span>}
          </p>
          <button type="submit" disabled={pending} className={buttonClass()}>
            {pending && busyId === null ? <Spinner className="h-4 w-4" /> : <FiSave />}
            {editingId ? "Simpan perubahan" : "Simpan nota"}
          </button>
        </div>
        {error && <p className="mt-3 text-sm text-terracotta">{error}</p>}
      </form>

      {/* Receipts by day */}
      {groups.length === 0 && looseLines.length === 0 ? (
        <div className="admin-card p-10 text-center text-sm text-ink/50">
          Belum ada penjualan tercatat untuk {monthLabel(month, year)}.
        </div>
      ) : (
        <div className="space-y-5">
          {groups.map(([day, items]) => (
            <section key={day || "none"}>
              <div className="mb-2 flex items-baseline justify-between gap-2 px-1">
                <h3 className={`text-sm font-semibold text-ink ${day ? "capitalize" : ""}`}>{day ? dayLabel(day) : "Tanpa tanggal"}</h3>
                <span className="whitespace-nowrap text-sm text-ink/60">{formatRupiah(items.reduce((s, r) => s + sum(r.lines), 0))}</span>
              </div>
              <div className="space-y-3">
                {items.map((r) => (
                  <article key={r.id} className={`overflow-hidden rounded-2xl border bg-cream ${editingId === r.id ? "border-terracotta" : "border-brown/15"}`}>
                    <header className="flex items-center gap-2 border-b border-brown/10 bg-cream-soft px-4 py-2.5">
                      <span className="shrink-0 rounded-md bg-ink/80 px-2 py-0.5 text-xs font-semibold text-cream" title={r.code ? `ID Nota ${r.code}` : undefined}>
                        No. {r.no}
                      </span>
                      <span className={`min-w-0 flex-1 [overflow-wrap:anywhere] text-sm font-medium ${r.customer ? "text-ink" : "italic text-ink/40"}`}>
                        {r.customer || "Tanpa nama toko"}
                      </span>
                      <span className="whitespace-nowrap text-sm font-semibold text-ink">{formatRupiah(sum(r.lines))}</span>
                      <InvoiceButton receiptId={r.id} phone={shopPhones?.[shopKey(r.customer)] ?? null} size="sm" label="Invoice" />
                      <button type="button" onClick={() => startEdit(r)} disabled={pending} className="rounded-lg p-1.5 tap text-ink/50 transition hover:bg-cream hover:text-ink disabled:opacity-40" aria-label={`Ubah nota No. ${r.no}`}>
                        <FiEdit2 />
                      </button>
                      <button type="button" onClick={() => remove(r)} disabled={pending} className="rounded-lg p-1.5 tap text-ink/50 transition hover:bg-red-50 hover:text-red-600 disabled:opacity-40" aria-label={`Hapus nota No. ${r.no}`}>
                        {busyId === r.id ? <Spinner className="h-4 w-4" /> : <FiTrash2 />}
                      </button>
                    </header>
                    {(r.note || r.debt > 0) && (
                      <div className="space-y-2 border-b border-brown/10 px-4 py-2">
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                          {r.debt > 0 &&
                            (owedOf(r) > 0 ? (
                              <span className="inline-flex flex-wrap items-center gap-1.5">
                                <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-semibold text-rose-700">
                                  Sisa piutang {formatRupiah(owedOf(r))}
                                </span>
                                {paidOf(r) > 0 && <span className="text-xs text-ink/50">dari {formatRupiah(r.debt)}</span>}
                                {payingId !== r.id && (
                                  <button
                                    type="button"
                                    onClick={() => setPayingId(r.id)}
                                    disabled={pending}
                                    className="inline-flex min-h-8 items-center gap-1 rounded-full px-2 text-xs font-medium text-olive transition hover:bg-olive/10 disabled:opacity-40"
                                  >
                                    <FiCreditCard /> Catat pembayaran
                                  </button>
                                )}
                              </span>
                            ) : (
                              <span className="rounded-full bg-olive/15 px-2.5 py-0.5 text-xs font-semibold text-olive">
                                Piutang {formatRupiah(r.debt)} lunas
                              </span>
                            ))}
                          {r.note && <p className="min-w-0 flex-1 text-xs text-ink/70 [overflow-wrap:anywhere]">{r.note}</p>}
                        </div>
                        <PaymentList payments={r.payments} onChanged={refreshAfterSync} />
                        {payingId === r.id && (
                          <PaymentForm
                            target={{ receiptId: r.id }}
                            remaining={owedOf(r)}
                            minDate={r.date}
                            onCancel={() => setPayingId(null)}
                            onDone={() => {
                              setPayingId(null);
                              refreshAfterSync();
                            }}
                          />
                        )}
                      </div>
                    )}
                    <ul className="divide-y divide-brown/10">
                      {r.lines.map((l) => (
                        <li key={l.id} className="flex items-center gap-3 px-4 py-2">
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm text-ink">
                              {l.flavor} <span className="text-ink/60">{l.size}</span>
                            </p>
                            <p className="text-xs text-ink/50">
                              {l.qty} × {formatRupiah(l.unitPrice)} <PriceTag text={tagOf(l.flavorId, l.size, l.unitPrice, r.customer)} />
                            </p>
                          </div>
                          <span className="whitespace-nowrap text-sm text-ink">{formatRupiah(l.amount)}</span>
                        </li>
                      ))}
                    </ul>
                  </article>
                ))}
              </div>
            </section>
          ))}

          {looseLines.length > 0 && (
            <section className="overflow-hidden admin-card">
              <header className="flex items-center justify-between gap-2 border-b border-brown/10 bg-cream-soft px-4 py-2.5">
                <h3 className="text-sm font-semibold text-ink">Tanpa nota</h3>
                <span className="whitespace-nowrap text-sm font-medium text-ink/70">{formatRupiah(sum(looseLines))}</span>
              </header>
              <p className="border-b border-brown/10 px-4 py-2 text-xs text-ink/50">
                Dari unggahan Excel lama tanpa kolom No./Tanggal/Nama Toko. Unggah ulang file bulan ini untuk memecahnya per nota.
              </p>
              <ul className="divide-y divide-brown/10">
                {looseLines.map((l) => (
                  <li key={l.id} className="flex items-center gap-3 px-4 py-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm text-ink">
                        {l.flavor} <span className="text-ink/60">{l.size}</span>
                      </p>
                      <p className="text-xs text-ink/50">
                        {l.qty} × {formatRupiah(l.unitPrice)}
                      </p>
                    </div>
                    <span className="whitespace-nowrap text-sm text-ink">{formatRupiah(l.amount)}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
