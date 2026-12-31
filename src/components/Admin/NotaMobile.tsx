"use client";

// The phone screen of "Nota": built for older users. Big text, big buttons
// with words (not just icons), one thing per screen. A day's receipts, and a
// new receipt: pick the shop (or repeat its last order) → tap products in the
// catalog → check and pay in the summary → send the receipt by WhatsApp.

import SempeRings from "./ui/SempeRings";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FiAlertTriangle, FiCalendar, FiCamera, FiCheck, FiChevronDown, FiChevronLeft, FiChevronRight, FiMinus, FiPlus, FiRotateCcw, FiSearch, FiX } from "react-icons/fi";
import { FaWhatsapp } from "react-icons/fa";
import { formatRupiah } from "@/lib/flavors";
import { todayWib } from "@/lib/materials";
import { defaultEntryDate, isDateInMonth, maxEntryDate, monthOf, monthRange } from "@/lib/sales-month";
import {
  debtFor,
  draftFromLines,
  draftTotals,
  initials,
  itemKey,
  linesFromDraft,
  longDate,
  payModeOf,
  payStatus,
  receiptText,
  shopKey,
  shopList,
  waLink,
  type DraftItems,
  type PayMode,
  type ShopLast,
} from "@/lib/nota";
import { openDraft, storeDraft, storedDraft, subscribeDraft, type NotaDraft } from "@/lib/nota-draft";
import { draftFromPhoto, type PhotoNotes, type PhotoWarning } from "@/lib/nota-photo/check";
import { copyDraft, photoOutcome } from "@/lib/nota-photo/outcome";
import { sendNotaPhoto } from "@/lib/nota-photo/send";
import { deleteReceipt, saveReceipt } from "@/app/admin/sales/actions";
import PaymentForm, { PaymentList } from "@/components/Admin/PaymentForm";
import type { Receipt } from "@/components/Admin/SalesEntryManager";
import DatePicker from "@/components/DatePicker";
import Spinner from "@/components/Spinner";
import { useRequestKey } from "@/components/Admin/use-request-key";
import { buttonClass } from "@/components/Button";
import InvoiceButton from "@/components/Admin/invoice/InvoiceButton";

type Flavor = { id: string; name: string; accent?: string };

type Props = {
  year: number;
  month: number;
  receipts: Receipt[];
  flavors: Flavor[];
  sizes: string[];
  prices: Record<string, number>; // "flavorId|size" -> price
  customers: string[];
  customerPrices: Record<string, Record<string, number>>; // shop key -> "flavorId|size" -> price (group + special)
  priceNotes?: Record<string, string>; // shop key -> "Pakai harga Kulakan"
  shopLasts?: ShopLast[]; // each shop's latest order of the last months
  shopPhones?: Record<string, string>; // shop key -> WhatsApp number (62…)
  autoSync?: boolean;
  initialDate?: string;
  photoOn?: boolean; // "Scan Nota": the AI fills in the form from a photo
  startNew?: boolean; // open a new nota right away (the bottom bar's round button)
};

type PaperLine = { name: string; size: string; qty: number; unitPrice: number };
type Saved = { id?: number; customer: string; total: number; debt: number; date: string; note: string; lines: PaperLine[] };
type View =
  | { kind: "list" }
  | { kind: "detail"; id: number }
  | { kind: "form"; editId: number | null; date: string; draft?: NotaDraft }
  | { kind: "done"; saved: Saved };

// Shared look: large, high-contrast, easy to hit (the shared Button, always big here).
const bigPrimary = buttonClass({ size: "lg" });
const bigSecondary = buttonClass({ variant: "secondary", size: "lg" });
const bigInput =
  "min-h-14 w-full rounded-2xl border-2 border-brown/25 bg-cream-soft px-4 text-xl text-ink outline-none focus:border-terracotta";
const card = "admin-card p-4";
const linkButton = "min-h-12 shrink-0 rounded-xl text-lg font-semibold text-terracotta underline underline-offset-4";

const sum = (items: { amount: number }[]) => items.reduce((s, x) => s + x.amount, 0);
const paidOf = (r: Receipt) => r.payments.reduce((s, p) => s + p.amount, 0);
const owedOf = (r: Receipt) => Math.max(0, r.debt - paidOf(r));
const shortDate = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("id-ID", { day: "numeric", month: "short", timeZone: "UTC" });
// "Jumat, 1 Jan 2027": fits on one line of a small phone.
const rowDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const shiftDay = (iso: string, delta: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + delta * 86_400_000).toISOString().slice(0, 10);
const yearsAround = (iso: string, today: string) => ({ minYear: Math.min(+iso.slice(0, 4), +today.slice(0, 4) - 5), maxYear: Math.max(+iso.slice(0, 4), +today.slice(0, 4) + 1) });
const digits = (s: string, max = 9) => s.replace(/\D/g, "").replace(/^0+(?=\d)/, "").slice(0, max);

// A steady colour per shop for its initials badge.
const AVATARS = ["bg-terracotta", "bg-olive", "bg-brown", "bg-amber-700", "bg-teal-700", "bg-rose-700"];
const avatarOf = (name: string) => AVATARS[[...shopKey(name)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % AVATARS.length];

function Avatar({ name, small }: { name: string; small?: boolean }) {
  return (
    <span
      aria-hidden
      className={`flex shrink-0 items-center justify-center rounded-full font-bold text-white ${name.trim() ? avatarOf(name) : "bg-ink/40"} ${
        small ? "h-11 w-11 text-base" : "h-12 w-12 text-lg"
      }`}
    >
      {name.trim() ? initials(name) : "?"}
    </span>
  );
}

export default function NotaMobile(props: Props) {
  const {
    year,
    month,
    receipts,
    flavors,
    sizes,
    prices,
    customers,
    customerPrices,
    priceNotes = {},
    shopLasts = [],
    shopPhones = {},
    autoSync,
    initialDate,
    startNew = false,
    photoOn = false,
  } = props;
  const ym = { year, month };
  const router = useRouter();
  const maxDate = maxEntryDate();
  const today = todayWib();
  const [day, setDay] = useState(() => initialDate ?? defaultEntryDate(ym));
  const [view, setView] = useState<View>(() => (startNew ? { kind: "form", editId: null, date: day } : { kind: "list" }));

  // Drop ?baru= from the address once the form is open, so reloading the page
  // later doesn't start another nota.
  useEffect(() => {
    if (!startNew) return;
    const url = new URL(window.location.href);
    url.searchParams.delete("baru");
    window.history.replaceState(null, "", url);
  }, [startNew]);

  const refresh = () => {
    router.refresh();
    if (autoSync) setTimeout(() => router.refresh(), 4000);
  };
  const go = (v: View) => {
    setView(v);
    window.scrollTo({ top: 0 });
  };

  function openDay(target: string) {
    if (!target || (maxDate && target > maxDate)) return;
    if (isDateInMonth(target, ym)) setDay(target);
    else {
      const t = monthOf(target);
      router.push(`/admin/sales?y=${t.year}&m=${t.month}&d=${target}`);
    }
  }

  const priceOf = (flavorId: string, size: string, shop: string) => {
    const k = itemKey(flavorId, size);
    return customerPrices[shopKey(shop)]?.[k] ?? prices[k] ?? 0;
  };
  const phoneOf = (shop: string) => shopPhones[shopKey(shop)] ?? null;
  const catalog = { flavors, sizes, priceOf, customers, customerPrices, priceNotes, shopLasts, photoOn, today };

  // A new nota left unfinished on this phone (see lib/nota-draft).
  const stored = useSyncExternalStore(subscribeDraft, storedDraft, () => null);
  const draft = useMemo(() => openDraft(stored, flavors.map((f) => f.id), sizes), [stored, flavors, sizes]);
  const draftCard = draft && (
    <DraftCard draft={draft} onContinue={() => go({ kind: "form", editId: null, date: draft.date, draft })} onDrop={() => storeDraft(null)} />
  );

  if (view.kind === "form") {
    const editing = view.editId ? receipts.find((r) => r.id === view.editId) ?? null : null;
    return (
      <NotaForm
        key={view.editId ?? `new-${view.date}-${view.draft?.savedAt ?? ""}`}
        ym={ym}
        date={view.date}
        editing={editing}
        draft={view.draft ?? null}
        draftCard={draftCard}
        catalog={catalog}
        maxDate={maxDate}
        onCancel={() => go(editing ? { kind: "detail", id: editing.id } : { kind: "list" })}
        onSaved={(saved) => {
          if (isDateInMonth(saved.date, ym)) setDay(saved.date);
          refresh();
          go({ kind: "done", saved });
        }}
      />
    );
  }

  if (view.kind === "done") {
    const { saved } = view;
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-3 rounded-2xl bg-olive/15 p-4">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-olive text-2xl text-white">
            <FiCheck />
          </span>
          <p className="text-2xl font-semibold text-ink">Nota tersimpan</p>
        </div>
        <ReceiptPaper date={saved.date} customer={saved.customer} lines={saved.lines} status={payStatus(saved.total, saved.debt)} owed={saved.debt} note={saved.note} />
        {saved.id && <InvoiceButton receiptId={saved.id} phone={phoneOf(saved.customer)} />}
        <WaShare
          phone={phoneOf(saved.customer)}
          text={receiptText({ date: saved.date, customer: saved.customer, lines: saved.lines, debt: saved.debt, note: saved.note })}
        />
        <button type="button" onClick={() => go({ kind: "form", editId: null, date: saved.date })} className={bigPrimary}>
          <FiPlus /> Buat nota lagi
        </button>
        <button
          type="button"
          onClick={() => {
            if (isDateInMonth(saved.date, ym)) go({ kind: "list" });
            else openDay(saved.date);
          }}
          className={bigSecondary}
        >
          Lihat daftar nota
        </button>
      </div>
    );
  }

  if (view.kind === "detail") {
    const r = receipts.find((x) => x.id === view.id);
    if (!r) {
      return (
        <div className="space-y-4">
          <p className={`${card} text-lg text-ink`}>Nota ini sudah tidak ada.</p>
          <button type="button" onClick={() => go({ kind: "list" })} className={bigSecondary}>
            <FiChevronLeft /> Kembali ke daftar
          </button>
        </div>
      );
    }
    return (
      <NotaDetail
        receipt={r}
        phone={phoneOf(r.customer)}
        canEdit={!!draftFromLines(r.lines, flavors.map((f) => f.id), sizes)}
        onBack={() => go({ kind: "list" })}
        onEdit={() => go({ kind: "form", editId: r.id, date: r.date ?? day })}
        onChanged={refresh}
        onDeleted={() => {
          refresh();
          go({ kind: "list" });
        }}
      />
    );
  }

  // List of the day's receipts, newest first.
  const dayReceipts = receipts.filter((r) => r.date === day).sort((a, b) => b.no - a.no);
  const dayTotal = dayReceipts.reduce((s, r) => s + sum(r.lines), 0);
  const next = shiftDay(day, 1);
  const canNext = !maxDate || next <= maxDate;
  const dayName = day === today ? "Hari ini" : day === shiftDay(today, -1) ? "Kemarin" : null;

  return (
    <div>
      {/* Phones: the day on the brown band, like the home */}
      <div className="max-md:relative max-md:-mx-4 max-md:-mt-4 max-md:overflow-hidden max-md:bg-linear-to-b max-md:from-ink max-md:via-[#6b3a22] max-md:to-terracotta max-md:px-4 max-md:pt-4 max-md:pb-10">
      <SempeRings className="md:hidden" />
      <section className={`${card} relative`}>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => openDay(shiftDay(day, -1))}
            aria-label="Hari sebelumnya"
            className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border-2 border-brown/25 bg-cream-soft text-2xl text-ink"
          >
            <FiChevronLeft />
          </button>
          <div className="min-w-0 flex-1 text-center">
            {dayName && <p className="text-base font-semibold text-terracotta">{dayName}</p>}
            <p className="text-lg leading-snug font-semibold text-ink">{longDate(day)}</p>
          </div>
          <button
            type="button"
            onClick={() => openDay(next)}
            disabled={!canNext}
            aria-label="Hari berikutnya"
            className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border-2 border-brown/25 bg-cream-soft text-2xl text-ink disabled:opacity-30"
          >
            <FiChevronRight />
          </button>
        </div>
        <div className="mt-3 flex items-center gap-2">
          <DatePicker label="Pilih tanggal" value={day} onChange={openDay} max={maxDate ?? undefined} {...yearsAround(day, today)} className="flex-1" />
          {day !== today && (
            <button type="button" onClick={() => openDay(today)} className="min-h-12 shrink-0 rounded-xl border-2 border-brown/25 bg-cream-soft px-4 text-base font-semibold text-ink">
              Hari ini
            </button>
          )}
        </div>
        <div className="@container mt-4 border-t border-brown/10 pt-4">
          <p className="text-base text-ink/70">Total</p>
          <p className="text-[clamp(1.25rem,11cqw,1.875rem)] leading-tight font-bold text-ink min-w-0 tabular-nums [overflow-wrap:anywhere]">{formatRupiah(dayTotal)}</p>
          <p className="mt-1 text-lg text-ink/80">
            <span className="font-semibold text-ink tabular-nums">{dayReceipts.length}</span> nota
          </p>
        </div>
      </section>
      </div>

      <div className="space-y-4 max-md:relative max-md:-mx-4 max-md:-mt-5 max-md:rounded-t-3xl max-md:bg-cream-soft max-md:px-4 max-md:pt-5 md:mt-4">
      {draftCard}
      <button type="button" onClick={() => go({ kind: "form", editId: null, date: day })} className={bigPrimary}>
        <FiPlus /> Buat nota baru
      </button>

      {dayReceipts.length === 0 ? (
        <p className={`${card} py-8 text-center text-lg text-ink/70`}>Belum ada nota di tanggal ini.</p>
      ) : (
        <ul className="space-y-3">
          {dayReceipts.map((r) => {
            const owed = owedOf(r);
            return (
              <li key={r.id}>
                <button
                  type="button"
                  onClick={() => go({ kind: "detail", id: r.id })}
                  className="block w-full rounded-2xl border-2 border-brown/15 bg-cream p-4 text-left max-md:border-brown/10 max-md:bg-white transition active:scale-[0.99] active:bg-cream-soft"
                >
                  <div className="flex items-start gap-3">
                    <Avatar name={r.customer} small />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-start justify-between gap-x-3">
                        <p className={`min-w-0 text-xl font-semibold [overflow-wrap:anywhere] ${r.customer ? "text-ink" : "text-ink/60 italic"}`}>
                          {r.customer || "Tanpa nama toko"}
                        </p>
                        <p className="ml-auto text-xl font-bold text-ink min-w-0 tabular-nums [overflow-wrap:anywhere]">{formatRupiah(sum(r.lines))}</p>
                      </div>
                      <p className="mt-1 line-clamp-2 text-base text-ink/75">{r.lines.map((l) => `${l.flavor} ${l.size} ×${l.qty}`).join(", ")}</p>
                    </div>
                  </div>
                  <div className="mt-3 flex items-center justify-between gap-2">
                    <span
                      className={`rounded-full px-3 py-1 text-base font-semibold ${owed > 0 ? "bg-rose-100 text-rose-800" : "bg-olive/15 text-olive"}`}
                    >
                      {owed > 0 ? `Belum lunas ${formatRupiah(owed)}` : "Lunas"}
                    </span>
                    <span className="inline-flex items-center gap-1 text-base font-medium text-terracotta">
                      Buka <FiChevronRight />
                    </span>
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      </div>
    </div>
  );
}

// ---- the receipt as paper, and sending it by WhatsApp ------------------------------

function ReceiptPaper({
  title,
  date,
  customer,
  lines,
  status,
  owed,
  note,
}: {
  title?: string;
  date: string | null;
  customer: string;
  lines: PaperLine[];
  status: string;
  owed: number;
  note?: string;
}) {
  const total = lines.reduce((s, l) => s + l.qty * l.unitPrice, 0);
  return (
    <section className="rounded-2xl border border-brown/15 bg-white px-4 py-5 shadow-sm">
      <p className="text-center text-base font-bold tracking-[0.15em] text-ink/70">SEMPE DOLLAR MURNI</p>
      <p className="text-center text-base text-ink/70">{title ?? "Nota penjualan"}</p>
      <p className={`mt-3 text-center text-2xl font-semibold [overflow-wrap:anywhere] ${customer ? "text-ink" : "text-ink/60 italic"}`}>
        {customer || "Tanpa nama toko"}
      </p>
      {date && <p className="text-center text-base text-ink/70">{longDate(date)}</p>}
      <ul className="mt-4 space-y-3 border-y-2 border-dashed border-brown/25 py-3">
        {lines.map((l, i) => (
          <li key={i} className="flex flex-wrap items-center justify-between gap-x-3">
            <div className="min-w-0">
              <p className="text-lg font-medium text-ink">
                {l.name} {l.size}
              </p>
              <p className="text-base text-ink/70">
                {l.qty} × {formatRupiah(l.unitPrice)}
              </p>
            </div>
            <p className="ml-auto text-lg font-semibold text-ink min-w-0 tabular-nums [overflow-wrap:anywhere]">{formatRupiah(l.qty * l.unitPrice)}</p>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="text-lg text-ink/80">Total</span>
        <span className="ml-auto text-3xl font-bold text-ink min-w-0 tabular-nums [overflow-wrap:anywhere]">{formatRupiah(total)}</span>
      </div>
      <p className={`mt-3 rounded-xl px-3 py-2 text-center text-lg font-semibold ${owed > 0 ? "bg-rose-100 text-rose-800" : "bg-olive/15 text-olive"}`}>{status}</p>
      {note && <p className="mt-3 rounded-xl bg-cream-soft p-3 text-base text-ink/80">{note}</p>}
    </section>
  );
}

const phoneText = (p: string) => `0${p.slice(2)}`.replace(/(\d{4})(?=\d)/g, "$1-");

function WaShare({ phone, text }: { phone: string | null; text: string }) {
  const [copied, setCopied] = useState(false);
  function copy() {
    navigator.clipboard
      ?.writeText(text)
      .then(() => setCopied(true))
      .catch(() => setCopied(false));
  }
  return (
    <div className="space-y-2">
      <a href={waLink(phone, text)} target="_blank" rel="noopener noreferrer" className={buttonClass({ size: "lg", className: "bg-[#128C7E] hover:bg-[#0f7a6e]" })}>
        <FaWhatsapp className="text-2xl" /> Kirim struk ke WhatsApp
      </a>
      <p className="px-1 text-center text-base text-ink/70">
        {phone ? `Ke nomor toko ${phoneText(phone)}` : "Nomor toko belum ada di daftar toko. Pilih kontaknya di WhatsApp."}
      </p>
      <button type="button" onClick={copy} className={bigSecondary}>
        {copied ? (
          <>
            <FiCheck /> Struk sudah disalin
          </>
        ) : (
          "Salin teks struk"
        )}
      </button>
    </div>
  );
}

// ---- one receipt ---------------------------------------------------------------

function NotaDetail({
  receipt: r,
  phone,
  canEdit,
  onBack,
  onEdit,
  onChanged,
  onDeleted,
}: {
  receipt: Receipt;
  phone: string | null;
  canEdit: boolean;
  onBack: () => void;
  onEdit: () => void;
  onChanged: () => void;
  onDeleted: () => void;
}) {
  const [paying, setPaying] = useState(false);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const total = sum(r.lines);
  const owed = owedOf(r);
  const lines = r.lines.map((l) => ({ name: l.flavor, size: l.size, qty: l.qty, unitPrice: l.unitPrice }));

  function remove() {
    if (!window.confirm(`Hapus nota ${r.customer || "tanpa nama"} (${formatRupiah(total)})?`)) return;
    setError(null);
    start(async () => {
      try {
        const res = await deleteReceipt(r.id);
        if (!res.ok) setError(res.error ?? "Gagal menghapus.");
        else onDeleted();
      } catch {
        setError("Koneksi bermasalah. Coba lagi.");
      }
    });
  }

  return (
    <div className="space-y-4">
      <button type="button" onClick={onBack} className={bigSecondary}>
        <FiChevronLeft /> Kembali ke daftar
      </button>

      <ReceiptPaper
        title={`Nota No. ${r.no}`}
        date={r.date}
        customer={r.customer}
        lines={lines}
        status={payStatus(total, r.debt, paidOf(r))}
        owed={owed}
        note={r.note}
      />

      {r.payments.length > 0 && (
        <section className={`rounded-2xl border-2 p-4 ${owed > 0 ? "border-rose-200 bg-rose-50" : "border-olive/30 bg-olive/10"}`}>
          {owed > 0 ? (
            <>
              <p className="text-2xl font-bold text-rose-800 min-w-0 tabular-nums [overflow-wrap:anywhere]">Sisa utang {formatRupiah(owed)}</p>
              {paidOf(r) > 0 && <p className="text-base text-rose-800/80">dari utang awal {formatRupiah(r.debt)}</p>}
            </>
          ) : (
            <p className="text-xl font-semibold text-olive">Utang sudah lunas</p>
          )}
          <p className="mt-3 text-lg font-semibold text-ink">Pembayaran utang</p>
          <div className="mt-1">
            <PaymentList payments={r.payments} onChanged={onChanged} />
          </div>
        </section>
      )}

      {paying ? (
        <section className={card}>
          <p className="mb-2 text-lg font-semibold text-ink">Catat pembayaran utang</p>
          <PaymentForm
            target={{ receiptId: r.id }}
            remaining={owed}
            minDate={r.date}
            onCancel={() => setPaying(false)}
            onDone={() => {
              setPaying(false);
              onChanged();
            }}
          />
        </section>
      ) : (
        owed > 0 && (
          <button type="button" onClick={() => setPaying(true)} className={bigPrimary}>
            Catat pembayaran utang
          </button>
        )
      )}

      <InvoiceButton receiptId={r.id} phone={phone} />
      <WaShare
        phone={phone}
        text={receiptText({ date: r.date, customer: r.customer, lines, debt: r.debt, paidLater: paidOf(r), note: r.note })}
      />

      {canEdit ? (
        <button type="button" onClick={onEdit} className={bigSecondary}>
          Ubah nota
        </button>
      ) : (
        <p className="rounded-xl bg-cream-soft p-3 text-base text-ink/75">Nota ini hanya bisa diubah lewat komputer.</p>
      )}
      <button
        type="button"
        onClick={remove}
        disabled={pending}
        className={buttonClass({ variant: "dangerOutline", size: "lg" })}
      >
        {pending && <Spinner className="h-5 w-5" />} Hapus nota
      </button>
      {error && <p className="rounded-xl bg-rose-50 p-3 text-lg text-rose-800">{error}</p>}
    </div>
  );
}

// ---- new / edit receipt -------------------------------------------------------------

type Catalog = {
  flavors: Flavor[];
  sizes: string[];
  priceOf: (flavorId: string, size: string, shop: string) => number;
  customers: string[];
  customerPrices: Record<string, Record<string, number>>;
  priceNotes: Record<string, string>;
  shopLasts: ShopLast[];
  photoOn: boolean;
  today: string;
};

// "Nota belum selesai": continue the one kept on this phone, or drop it.
function DraftCard({ draft, onContinue, onDrop }: { draft: NotaDraft; onContinue: () => void; onDrop: () => void }) {
  const { amount, qty } = draftTotals(draft.items);
  return (
    <section className="rounded-2xl border-2 border-amber-300 bg-amber-50 p-4">
      <p className="text-lg font-semibold text-amber-900">Nota belum selesai</p>
      <p className="mt-1 text-xl font-semibold text-ink [overflow-wrap:anywhere]">{draft.customer || "Tanpa nama toko"}</p>
      <p className="text-lg text-ink/80">
        {qty} pcs · {formatRupiah(amount)}
      </p>
      <button type="button" onClick={onContinue} className={`${bigPrimary} mt-3`}>
        Lanjutkan <FiChevronRight />
      </button>
      <button
        type="button"
        onClick={() => window.confirm("Hapus nota yang belum selesai ini?") && onDrop()}
        className={`${linkButton} mt-1 w-full`}
      >
        Hapus
      </button>
    </section>
  );
}

function NotaForm({
  ym,
  date: startDate,
  editing,
  draft,
  draftCard,
  catalog,
  maxDate,
  onCancel,
  onSaved,
}: {
  ym: { year: number; month: number };
  date: string;
  editing: Receipt | null;
  draft: NotaDraft | null; // continue this one
  draftCard: React.ReactNode; // offer to continue, on the first step
  catalog: Catalog;
  maxDate: string | null;
  onCancel: () => void;
  onSaved: (saved: Saved) => void;
}) {
  const { flavors, sizes, priceOf, customers, priceNotes, shopLasts, photoOn, today } = catalog;
  const flavorIds = flavors.map((f) => f.id);
  const editTotal = editing ? sum(editing.lines) : 0;
  const editPaid = editing ? paidOf(editing) : 0;

  // The shop's prices for every line still on the automatic price.
  const repriced = (all: DraftItems, shop: string): DraftItems =>
    Object.fromEntries(
      Object.entries(all).map(([k, item]) => {
        const [flavorId, s] = k.split("|");
        return [k, item.touched ? item : { ...item, price: String(priceOf(flavorId, s, shop)) }];
      }),
    );

  // "shop": pick the shop; "items": the catalog. The summary opens over it.
  const [stage, setStage] = useState<"shop" | "items">(editing || draft ? "items" : "shop");
  const [sheetKeys, setSheetKeys] = useState<string[] | null>(null);
  const [date, setDate] = useState(startDate);
  const [customer, setCustomer] = useState(editing?.customer ?? draft?.customer ?? "");
  const [items, setItems] = useState<DraftItems>(() => (editing && draftFromLines(editing.lines, flavorIds, sizes)) || (draft ? repriced(draft.items, draft.customer) : {}));
  const [size, setSize] = useState<string | null>(null);
  const [payMode, setPayMode] = useState<PayMode>(editing ? payModeOf(editing.debt, editTotal) : draft?.payMode ?? "LUNAS");
  const [paidText, setPaidText] = useState(editing && editing.debt > 0 && editing.debt < editTotal ? String(editTotal - editing.debt) : draft?.paidText ?? "");
  const [note, setNote] = useState(editing?.note ?? draft?.note ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  // Continuing a nota keeps its key: its last save may have gone through.
  const request = useRequestKey(draft?.requestKey);
  // Filled in from a photo: what to check, and the photo itself to compare with
  // (only on this screen; it is never stored).
  const [photo, setPhoto] = useState<PhotoNotes | null>(draft?.photo ?? null);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  // On a slow connection the button is visible before it works; a photo chosen
  // then would be lost without a word.
  const ready = useSyncExternalStore(neverChanges, () => true, () => false);
  useEffect(() => () => void (photoUrl && URL.revokeObjectURL(photoUrl)), [photoUrl]);

  const totals = draftTotals(items);
  const lines = linesFromDraft(items, flavorIds, sizes);
  const debt = debtFor(payMode, totals.amount, Number(paidText) || 0);
  const priceNote = priceNotes[shopKey(customer)];
  const lastOf = (name: string) => shopLasts.find((l) => shopKey(l.name) === shopKey(name)) ?? null;
  const flavorName = (id: string) => flavors.find((f) => f.id === id)?.name ?? id;
  // Editing keeps the receipt in its month (it belongs to that month's report).
  const range = editing ? monthRange(ym) : null;
  const dateMax = range ? (maxDate && maxDate < range.last ? maxDate : range.last) : maxDate ?? undefined;

  // Keep a new nota on the phone while it is being typed.
  const keep = !editing && totals.qty > 0;
  const kept = useRef(!!draft);
  useEffect(() => {
    if (keep) {
      storeDraft({ savedAt: Date.now(), date, customer, items, payMode, paidText, note, requestKey: request.key(), ...(photo ? { photo } : {}) });
      kept.current = true;
    } else if (kept.current) {
      storeDraft(null); // every product was taken off again
      kept.current = false;
    }
  }, [keep, date, customer, items, payMode, paidText, note, photo, request]);
  function forgetDraft() {
    if (editing) return;
    kept.current = false;
    storeDraft(null);
  }

  // The summary sheet: no page scrolling behind it, Escape closes it.
  const sheetOpen = sheetKeys !== null;
  useEffect(() => {
    if (!sheetOpen) return;
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setSheetKeys(null);
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = before;
      window.removeEventListener("keydown", onKey);
    };
  }, [sheetOpen]);

  const toTop = () => window.scrollTo({ top: 0 });
  const dropEmpty = (all: DraftItems) => Object.fromEntries(Object.entries(all).filter(([, i]) => Number(i.qty) > 0));

  function fromLast(last: ShopLast, shop: string): DraftItems {
    const out: DraftItems = {};
    for (const l of last.lines) {
      if (!l.flavorId || !flavorIds.includes(l.flavorId) || !sizes.includes(l.size)) continue;
      const k = itemKey(l.flavorId, l.size);
      out[k] = { qty: String((Number(out[k]?.qty) || 0) + l.qty), price: String(priceOf(l.flavorId, l.size, shop)), touched: false };
    }
    return out;
  }

  // Looked at or changed by hand: that note has done its work.
  const checked = (about: PhotoWarning["about"]) => setPhoto((p) => p && { ...p, warnings: p.warnings.filter((w) => w.about !== about) });
  const checkedRow = (k: string) => setPhoto((p) => p && { ...p, rowWarnings: Object.fromEntries(Object.entries(p.rowWarnings).filter(([key]) => key !== k)) });

  async function readPhoto(file: File) {
    setError(null);
    setReading(true);
    const res = await sendNotaPhoto(file);
    setReading(false);
    if ("error" in res) return setError(res.error);
    if (!res.reading.isNota) return setError("Foto ini sepertinya bukan nota. Coba lagi, seluruh kertasnya harus kelihatan.");
    const d = draftFromPhoto(res.reading, { flavors, sizes, customers, priceOf, today: maxDate ?? today });
    const keys = Object.keys(d.items);
    request.next(); // another nota
    setPhoto({ paperTotal: d.paperTotal, warnings: d.warnings, rowWarnings: d.rowWarnings, call: { id: res.callId, draft: copyDraft(d) } });
    setPhotoUrl(URL.createObjectURL(file));
    setDate(d.date);
    setCustomer(d.customer);
    setItems(d.items);
    setPayMode(d.payMode);
    setPaidText(d.paidText);
    setSize(null);
    setStage("items");
    toTop();
    if (keys.length) setSheetKeys(keys);
    else setError("Barangnya tidak terbaca. Pilih sendiri di bawah, atau foto lagi.");
  }

  function chooseShop(name: string, repeat: ShopLast | null) {
    if (repeat && totals.qty > 0 && !window.confirm("Ganti barang yang sudah dipilih dengan pesanan terakhir toko ini?")) return;
    setCustomer(name);
    setItems((all) => (repeat ? fromLast(repeat, name) : repriced(all, name)));
    if (repeat) setPhoto(null); // other products: the photo's notes no longer apply
    checked("shop");
    setSize(null);
    setError(null);
    setStage("items");
    toTop();
  }

  function setQty(flavorId: string, s: string, qty: string) {
    const k = itemKey(flavorId, s);
    checkedRow(k);
    setItems((all) => {
      const old = all[k];
      return { ...all, [k]: { qty, price: old?.touched ? old.price : String(priceOf(flavorId, s, customer)), touched: old?.touched ?? false } };
    });
  }

  function setPrice(flavorId: string, s: string, price: string) {
    const k = itemKey(flavorId, s);
    checkedRow(k);
    setItems((all) => ({ ...all, [k]: { qty: all[k]?.qty ?? "", price, touched: true } }));
  }

  const removeItem = (k: string) =>
    setItems((all) => Object.fromEntries(Object.entries(all).filter(([key]) => key !== k)));

  function openSheet() {
    if (!lines.length) {
      setError("Ketuk rasa di atas untuk menambah barang.");
      return;
    }
    setError(null);
    setSheetKeys(lines.map((l) => itemKey(l.flavorId, l.sizeLabel)));
  }

  function closeSheet() {
    setSheetKeys(null);
    setError(null);
    setItems(dropEmpty);
  }

  function cancel() {
    if (!editing && totals.qty > 0 && !window.confirm("Batalkan nota ini? Barang yang sudah dipilih akan hilang.")) return;
    if (kept.current) forgetDraft();
    onCancel();
  }

  // allowDuplicate: the admin confirmed it is a second receipt, not the same one twice.
  function save(allowDuplicate = false) {
    setError(null);
    if (!lines.length) {
      setError("Isi jumlah barang dulu.");
      return;
    }
    const t = monthOf(date);
    start(async () => {
      try {
        const res = await saveReceipt({
          id: editing?.id,
          year: editing ? ym.year : t.year,
          month: editing ? ym.month : t.month,
          date,
          customer,
          note,
          debt,
          lines,
          allowDuplicate,
          requestKey: request.key(),
          ...(photo?.call ? { photo: { callId: photo.call.id, outcome: photoOutcome(photo.call.draft, { date, customer, items, payMode, paidText }) } } : {}),
        });
        if (!res.ok && res.duplicate) {
          if (window.confirm(res.error)) save(true);
        } else if (!res.ok) setError(res.error ?? "Gagal menyimpan.");
        else {
          forgetDraft();
          onSaved({
            id: res.id,
            customer: customer.trim(),
            total: totals.amount,
            debt,
            date,
            note: note.trim(),
            lines: lines.map((l) => ({ name: flavorName(l.flavorId), size: l.sizeLabel, qty: l.qty, unitPrice: l.unitPrice })),
          });
        }
      } catch {
        setError(
          editing
            ? "Koneksi bermasalah. Coba lagi."
            : "Koneksi bermasalah, nota belum tersimpan. Isinya aman di HP ini. Coba lagi kalau sinyalnya sudah ada.",
        );
      }
    });
  }

  // The date is one big row; tapping it opens the day, month and year wheels.
  const dateLine = (
    <DatePicker
      label="Tanggal nota"
      value={date}
      min={range?.first}
      max={dateMax}
      {...yearsAround(date, today)}
      onChange={(iso) => {
        setDate(iso);
        checked("date");
      }}
      buttonClassName="flex min-h-16 w-full items-center gap-3 rounded-2xl border border-brown/15 bg-cream-soft px-3 py-2 text-left transition active:bg-cream focus-visible:border-terracotta"
    >
      <span aria-hidden className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-terracotta/10 text-xl text-terracotta">
        <FiCalendar />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-base leading-tight text-ink/65">Tanggal</span>
        <span className="block text-lg leading-snug font-semibold text-ink">{rowDate(date)}</span>
      </span>
      <FiChevronDown aria-hidden className="shrink-0 text-xl text-ink/50" />
    </DatePicker>
  );

  // ---- step 1: which shop -----------------------------------------------------------
  if (stage === "shop") {
    const backToItems = !!editing || totals.qty > 0;
    return (
      <div className="group pb-4" data-hide-tabbar>
        {/* Phones: the title on the brown band, like the home, and one card half over it */}
        <header className="max-md:relative max-md:-mx-4 max-md:-mt-4 max-md:overflow-hidden max-md:bg-linear-to-b max-md:from-ink max-md:via-[#6b3a22] max-md:to-terracotta max-md:px-4 max-md:pt-3 max-md:pb-16 md:mb-3">
          <SempeRings className="md:hidden" />
          <div className="relative flex items-center justify-between gap-2">
            <h2 className="text-2xl font-semibold text-cream md:text-ink">{backToItems ? "Ganti toko" : "Nota baru"}</h2>
            <button
              type="button"
              onClick={backToItems ? () => setStage("items") : cancel}
              className="inline-flex min-h-12 shrink-0 items-center gap-1.5 rounded-full bg-cream/15 pr-5 pl-4 text-lg font-semibold text-cream ring-1 ring-cream/25 transition active:bg-cream/25 md:bg-cream md:text-ink md:ring-brown/20"
            >
              {backToItems ? <FiChevronLeft aria-hidden /> : <FiX aria-hidden />}
              {backToItems ? "Kembali" : "Batal"}
            </button>
          </div>
        </header>

        <section className={`${card} relative z-10 max-md:-mt-12`}>
          {dateLine}
          <ShopSearch shopLasts={shopLasts} customers={customers} onPick={(name) => chooseShop(name, null)} />
          <button
            type="button"
            onClick={() => chooseShop("", null)}
            className="mt-2 -mb-2 flex min-h-12 w-full items-center justify-center gap-1 rounded-xl text-lg font-semibold text-ink/75 transition active:bg-cream-soft"
          >
            Lanjut tanpa nama toko <FiChevronRight aria-hidden />
          </button>
        </section>

        {!backToItems && draftCard && <div className="mt-4">{draftCard}</div>}

        {/* At the bottom, in reach of the thumb. Out of the way while the list of shops is open. */}
        {photoOn && !backToItems && (
          <div className="space-y-2 group-has-[#nota-shop-list]:hidden max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:z-20 max-md:bg-linear-to-t max-md:from-cream-soft max-md:via-cream-soft max-md:to-cream-soft/0 max-md:px-4 max-md:pt-5 max-md:pb-[max(1rem,env(safe-area-inset-bottom))] md:mt-4">
            <div role="status">{error && <p className="rounded-xl bg-rose-50 p-3 text-lg font-medium text-rose-800">{error}</p>}</div>
            <label className={buttonClass({ size: "lg", className: `min-h-16 text-xl shadow-lg ${ reading || !ready ? "pointer-events-none opacity-70" : "focus-within:border-ink"}` })}>
              {reading ? <Spinner className="h-5 w-5" /> : <FiCamera className="text-2xl" />}
              {reading ? "Membaca foto…" : "Scan Nota"}
              <input
                type="file"
                accept="image/*"
                disabled={reading || !ready}
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = ""; // the same photo can be chosen again
                  if (file) void readPhoto(file);
                }}
              />
            </label>
          </div>
        )}
      </div>
    );
  }

  // ---- step 2: the catalog -----------------------------------------------------------
  const qtyOf = (k: string) => Number(items[k]?.qty) || 0;
  const sizePcs = (s: string) => flavorIds.reduce((n, id) => n + qtyOf(itemKey(id, s)), 0);
  const pricedSizes = sizes.filter((s) => sizePcs(s) > 0 || flavorIds.some((id) => priceOf(id, s, customer) > 0));
  const tabs = pricedSizes.length ? pricedSizes : sizes;
  const active = size && tabs.includes(size) ? size : tabs.find((s) => sizePcs(s) > 0) ?? tabs[0];
  const pricedFlavors = flavors.filter((f) => itemKey(f.id, active) in items || priceOf(f.id, active, customer) > 0);
  const tiles = pricedFlavors.length ? pricedFlavors : flavors;
  const last = editing ? null : lastOf(customer);

  return (
    <div className="space-y-4" data-hide-tabbar>
      <section className={`${card} flex items-start gap-3`}>
        <Avatar name={customer} />
        <div className="min-w-0 flex-1">
          <p className="text-base text-ink/70">
            {editing ? "Ubah nota" : "Nota baru"} · <span className="whitespace-nowrap">{shortDate(date)}</span>
          </p>
          <p className={`text-xl font-semibold [overflow-wrap:anywhere] ${customer.trim() ? "text-ink" : "text-ink/60 italic"}`}>
            {customer.trim() || "Tanpa nama toko"}
          </p>
          {priceNote && <p className="text-base font-medium text-olive">✓ {priceNote}</p>}
          <button
            type="button"
            onClick={() => {
              setStage("shop");
              toTop();
            }}
            className={buttonClass({ variant: "secondary", size: "sm", className: "mt-2 rounded-full px-4" })}
          >
            Ganti toko
          </button>
        </div>
      </section>

      {last && totals.qty === 0 && (
        <button type="button" onClick={() => chooseShop(customer, last)} className={bigSecondary}>
          <FiRotateCcw /> Ulangi pesanan terakhir
        </button>
      )}

      <div>
        <p className="mb-2 px-1 text-base font-medium text-ink/70">Pilih ukuran</p>
        <div role="tablist" aria-label="Ukuran" className="flex flex-wrap gap-2">
          {tabs.map((s) => {
            const on = s === active;
            const pcs = sizePcs(s);
            return (
              <button
                key={s}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => setSize(s)}
                className={`inline-flex min-h-12 items-center gap-2 rounded-full border-2 px-4 text-lg font-semibold transition ${
                  on ? "border-ink bg-ink text-cream" : "border-brown/25 bg-cream-soft text-ink"
                }`}
              >
                {s}
                {pcs > 0 && (
                  <span className={`rounded-full px-2 text-base tabular-nums ${on ? "bg-cream text-ink" : "bg-olive text-white"}`}>{pcs}</span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div role="tabpanel" aria-label={`Rasa ukuran ${active}`} className="grid gap-2 sm:grid-cols-2">
        {tiles.map((f) => {
          const k = itemKey(f.id, active);
          return (
            <FlavorTile
              key={k}
              name={f.name}
              accent={f.accent}
              size={active}
              price={items[k] ? Number(items[k].price) || 0 : priceOf(f.id, active, customer)}
              qty={items[k]?.qty}
              onQty={(q) => {
                setSize(active);
                setQty(f.id, active, q);
              }}
              onRemove={() => removeItem(k)}
            />
          );
        })}
      </div>

      <button type="button" onClick={cancel} className={bigSecondary}>
        {editing ? "Batal ubah" : "Batal"}
      </button>

      {/* The cart: always in reach at the bottom. */}
      <div className="sticky bottom-0 z-10 -mx-4 bg-linear-to-t from-cream-soft via-cream-soft to-cream-soft/0 px-4 pt-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:-mx-6 sm:px-6">
        {error && !sheetOpen && <p className="mb-2 rounded-xl bg-rose-50 p-3 text-lg font-medium text-rose-800">{error}</p>}
        <button
          type="button"
          onClick={openSheet}
          className={`flex min-h-16 w-full items-center gap-3 rounded-2xl px-4 py-3 text-left shadow-lg transition active:scale-[0.99] ${
            totals.qty > 0 ? "bg-ink text-cream" : "bg-ink/70 text-cream/90"
          }`}
        >
          <span className="min-w-0 flex-1">
            <span className="block text-base text-cream/80">
              {totals.qty > 0 ? `${lines.length} barang · ${totals.qty} pcs` : "Belum ada barang"}
            </span>
            <span className={`block font-bold tabular-nums [overflow-wrap:anywhere] ${totals.amount >= 100_000_000 ? "text-xl" : "text-2xl"}`}>{formatRupiah(totals.amount)}</span>
          </span>
          <span className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-terracotta px-4 py-3 text-lg font-semibold text-white">
            Bayar <FiChevronRight />
          </span>
        </button>
      </div>

      {/* ---- step 3: the summary and payment, over the catalog ---- */}
      {sheetKeys && (
        <div className="fixed inset-0 z-[60] flex flex-col justify-end bg-black/50" onClick={closeSheet}>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="nota-sheet-title"
            onClick={(e) => e.stopPropagation()}
            className="max-h-[94dvh] space-y-4 overflow-y-auto overscroll-contain rounded-t-3xl bg-cream px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-2xl"
          >
            <div className="mx-auto h-1.5 w-12 rounded-full bg-brown/30" aria-hidden />
            <div className="flex items-center justify-between gap-2">
              <h2 id="nota-sheet-title" className="text-2xl font-semibold text-ink">
                Periksa nota
              </h2>
              <button type="button" onClick={closeSheet} className="min-h-12 rounded-xl border-2 border-brown/25 bg-cream-soft px-4 text-lg font-semibold text-ink">
                Tutup
              </button>
            </div>

            {photo && <PhotoCompare url={photoUrl} />}

            <section className="admin-card md:bg-cream-soft p-4">
              <p className="text-xl font-semibold text-ink [overflow-wrap:anywhere]">{customer.trim() || "Tanpa nama toko"}</p>
              <Notes photo={photo} about="shop" />
              <div className="mt-2">{dateLine}</div>
              <Notes photo={photo} about="date" />
              <Notes photo={photo} about="items" />
              <div className="mt-3 space-y-2">
                {sheetKeys.map((k) => {
                  const [flavorId, s] = k.split("|");
                  return (
                    <ItemRow
                      key={k}
                      title={`${flavorName(flavorId)} ${s}`}
                      item={items[k]}
                      listPrice={priceOf(flavorId, s, customer)}
                      warning={photo?.rowWarnings[k]}
                      onQty={(q) => setQty(flavorId, s, q)}
                      onPrice={(p) => setPrice(flavorId, s, p)}
                    />
                  );
                })}
              </div>
              <div className="mt-3 flex flex-wrap items-baseline justify-between gap-x-3 border-t border-brown/15 pt-3">
                <span className="text-lg text-ink/80">Total ({totals.qty} pcs)</span>
                <span className="ml-auto text-3xl font-bold text-ink min-w-0 tabular-nums [overflow-wrap:anywhere]">{formatRupiah(totals.amount)}</span>
              </div>
              {photo?.paperTotal != null &&
                (photo.paperTotal === totals.amount ? (
                  <p className="mt-2 flex items-center gap-2 text-lg font-semibold text-olive">
                    <FiCheck className="shrink-0" /> Sama dengan total di kertas
                  </p>
                ) : (
                  <Note text={`Total di kertas ${formatRupiah(photo.paperTotal)}. Cari baris yang berbeda.`} />
                ))}
            </section>

            <section className="admin-card md:bg-cream-soft p-4" role="radiogroup" aria-label="Pembayaran">
              <p className="mb-2 text-lg font-semibold text-ink">Pembayaran</p>
              <Notes photo={photo} about="payment" />
              <div className="mt-2 space-y-2">
                {(
                  [
                    ["LUNAS", "Lunas", "Sudah dibayar semua"],
                    ["BELUM", "Belum bayar", "Semua jadi utang"],
                    ["SEBAGIAN", "Bayar sebagian", "Sisanya jadi utang"],
                  ] as const
                ).map(([mode, title, hint]) => {
                  const on = payMode === mode;
                  return (
                    <button
                      key={mode}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => {
                        setPayMode(mode);
                        checked("payment");
                      }}
                      className={`flex min-h-16 w-full items-center gap-3 rounded-2xl border-2 px-4 text-left transition ${
                        on ? "border-terracotta bg-terracotta/10" : "border-brown/20 bg-cream"
                      }`}
                    >
                      <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 ${on ? "border-terracotta bg-terracotta text-white" : "border-brown/40"}`}>
                        {on && <FiCheck />}
                      </span>
                      <span>
                        <span className="block text-lg font-semibold text-ink">{title}</span>
                        <span className="block text-base text-ink/70">{hint}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
              {payMode === "SEBAGIAN" && (
                <label className="mt-3 block">
                  <span className="text-base font-medium text-ink/70">Sudah dibayar berapa? (Rp)</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={paidText}
                    onChange={(e) => setPaidText(digits(e.target.value))}
                    placeholder="0"
                    className={`${bigInput} mt-1`}
                  />
                  {Number(paidText) > 0 && <span className="mt-1 block text-lg text-ink/80">= {formatRupiah(Number(paidText))}</span>}
                </label>
              )}
              {debt > 0 && <p className="mt-3 text-xl font-semibold text-rose-700">Utang: {formatRupiah(debt)}</p>}
              {editPaid > 0 && <p className="mt-2 text-base text-ink/70">Sudah ada pembayaran utang {formatRupiah(editPaid)} untuk nota ini.</p>}
            </section>

            <label className="block">
              <span className="px-1 text-base font-medium text-ink/70">Keterangan (boleh kosong)</span>
              <input type="text" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} className={`${bigInput} mt-1 text-lg`} />
            </label>

            {error && <p className="rounded-xl bg-rose-50 p-3 text-lg font-medium text-rose-800">{error}</p>}
            <button type="button" onClick={() => save()} disabled={pending || totals.qty === 0} className={bigPrimary}>
              {pending ? <Spinner className="h-5 w-5" /> : <FiCheck />} Simpan nota
            </button>
            <button type="button" onClick={closeSheet} disabled={pending} className={bigSecondary}>
              <FiPlus /> Tambah barang lagi
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

const neverChanges = () => () => {};

// ---- filled in from a photo ----------------------------------------------------------

function Note({ text }: { text: string }) {
  return (
    <p className="mt-2 flex gap-2 rounded-xl bg-amber-100 p-3 text-base font-medium text-amber-950">
      <FiAlertTriangle aria-hidden className="mt-1 shrink-0" />
      <span className="min-w-0 [overflow-wrap:anywhere]">{text}</span>
    </p>
  );
}

const Notes = ({ photo, about }: { photo: PhotoNotes | null; about: PhotoWarning["about"] }) =>
  photo?.warnings.filter((w) => w.about === about && !w.total).map((w) => <Note key={w.text} text={w.text} />);

// The photo next to the form. Flavors are named on purpose: they all cost the
// same, so a misread one is the mistake that no sum can catch.
function PhotoCompare({ url }: { url: string | null }) {
  const [large, setLarge] = useState(false);
  return (
    <section className="admin-card p-4 md:bg-cream-soft">
      <p className="text-lg font-semibold text-ink">Diisi dari foto oleh AI</p>
      <p className="text-lg text-ink/80">Cocokkan dengan kertasnya, terutama rasanya.</p>
      {url && (
        <button type="button" onClick={() => setLarge(!large)} aria-expanded={large} className="mt-3 block w-full overflow-hidden rounded-xl border-2 border-brown/20 bg-white">
          {/* eslint-disable-next-line @next/next/no-img-element -- a local photo, never uploaded for display */}
          <img src={url} alt="Foto nota penjualan" className={large ? "w-full" : "h-44 w-full object-cover object-center"} />
          <span className="block py-2 text-center text-lg font-semibold text-terracotta underline underline-offset-4">{large ? "Kecilkan foto" : "Besarkan foto"}</span>
        </button>
      )}
    </section>
  );
}

// The shop search: tapping it opens the regular shops (latest order first),
// typing narrows them down or offers the typed name as a new shop.
function ShopSearch({ shopLasts, customers, onPick }: { shopLasts: ShopLast[]; customers: string[]; onPick: (name: string) => void }) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);

  const typed = query.trim().replace(/\s+/g, " ");
  const entries = shopList(shopLasts, customers, typed, typed ? 20 : 8);
  const exact = !!typed && entries.some((e) => shopKey(e.name) === shopKey(typed));
  const row = "flex min-h-14 w-full items-center gap-3 rounded-xl px-3 text-left text-xl text-ink active:bg-cream [overflow-wrap:anywhere]";

  return (
    <div ref={boxRef} className="relative mt-4">
      <label htmlFor="nota-shop" className="mb-1.5 block px-1 text-lg font-semibold text-ink">
        Untuk toko mana?
      </label>
      <div className="relative">
        <FiSearch aria-hidden className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-2xl text-ink/50" />
        <input
          id="nota-shop"
          type="search"
          value={query}
          maxLength={100}
          autoComplete="off"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls="nota-shop-list"
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
          placeholder="Pilih atau cari toko"
          className="min-h-16 w-full rounded-2xl border border-brown/15 bg-cream-soft pr-4 pl-12 text-lg text-ink outline-none placeholder:text-ink/50 focus:border-terracotta focus-visible:outline-0!"
        />
      </div>
      {open && (
        <div
          id="nota-shop-list"
          className="absolute inset-x-0 top-full z-20 mt-2 max-h-[55dvh] overflow-y-auto overscroll-contain rounded-2xl border-2 border-brown/20 bg-cream-soft p-2 shadow-xl"
        >
          {entries.length > 0 ? (
            <>
              {!typed && <p className="px-3 pt-1 pb-1 text-base text-ink/70">Toko langganan</p>}
              <ul className="divide-y divide-brown/10">
                {entries.map(({ name }) => (
                  <li key={name}>
                    <button type="button" onClick={() => onPick(name)} className={row}>
                      {name}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            !typed && <p className="px-3 py-3 text-lg text-ink/70">Belum ada toko. Ketik namanya.</p>
          )}
          {/* Last, so a partly typed name of a known shop isn't saved as a new one by mistake. */}
          {typed && !exact && (
            <button
              type="button"
              onClick={() => onPick(typed)}
              className={`${row} font-semibold text-terracotta ${entries.length ? "mt-1 border-t-2 border-dashed border-brown/20 pt-1" : ""}`}
            >
              <FiPlus className="shrink-0 text-2xl" />
              <span className="min-w-0">Toko baru: {typed}</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}

// One flavour in the catalog, one per row: tap to add one, then − / number / +.
function FlavorTile({
  name,
  accent,
  size,
  price,
  qty,
  onQty,
  onRemove,
}: {
  name: string;
  accent?: string;
  size: string;
  price: number;
  qty: string | undefined; // undefined: not on the receipt
  onQty: (qty: string) => void;
  onRemove: () => void;
}) {
  const n = Number(qty) || 0;
  const label = `${name} ${size}`;
  const stripe = accent ? { borderLeftColor: accent } : undefined;
  const info = (
    <span className="block min-w-0 flex-1 basis-24">
      <span className="block text-xl leading-tight font-semibold text-ink [overflow-wrap:anywhere]">{name}</span>
      <span className="block text-base text-ink/70">{price ? formatRupiah(price) : "belum ada harga"}</span>
    </span>
  );
  if (qty === undefined) {
    return (
      <button
        type="button"
        onClick={() => onQty("1")}
        aria-label={`Tambah ${label}`}
        style={stripe}
        className="flex min-h-20 w-full items-center gap-3 rounded-2xl border-2 border-l-8 border-brown/15 bg-cream px-3 py-2 text-left transition active:scale-[0.98]"
      >
        {info}
        <span className="inline-flex min-h-12 shrink-0 items-center gap-1 rounded-xl border-2 border-terracotta/40 bg-cream-soft px-4 text-lg font-semibold text-terracotta">
          <FiPlus /> Tambah
        </span>
      </button>
    );
  }
  const step = (d: number) => {
    const next = Math.max(0, n + d);
    if (next === 0) onRemove();
    else onQty(String(next));
  };
  return (
    <div style={stripe} className="flex min-h-20 flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border-2 border-l-8 border-olive bg-olive/10 px-3 py-2">
      {info}
      <div className="ml-auto flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          onClick={() => step(-1)}
          aria-label={`Kurangi ${label}`}
          className="flex h-12 w-12 items-center justify-center rounded-xl border-2 border-brown/25 bg-cream text-2xl text-ink"
        >
          <FiMinus />
        </button>
        <input
          type="text"
          inputMode="numeric"
          value={qty}
          onChange={(e) => onQty(digits(e.target.value, 6))}
          onFocus={(e) => e.currentTarget.select()}
          onBlur={() => n === 0 && onRemove()}
          aria-label={`Jumlah ${label}`}
          className="h-12 w-[4.5rem] rounded-xl border-2 border-brown/25 bg-white text-center text-xl font-semibold text-ink tabular-nums outline-none focus:border-terracotta"
        />
        <button type="button" onClick={() => step(1)} aria-label={`Tambah ${label}`} className="flex h-12 w-12 items-center justify-center rounded-xl bg-olive text-2xl text-white">
          <FiPlus />
        </button>
      </div>
    </div>
  );
}

// One product in the summary: − / number / + and its price.
function ItemRow({
  title,
  item,
  listPrice,
  warning,
  onQty,
  onPrice,
}: {
  title: string;
  item: { qty: string; price: string; touched: boolean } | undefined;
  listPrice: number;
  warning?: string; // from a photo: what to check in this row
  onQty: (qty: string) => void;
  onPrice: (price: string) => void;
}) {
  const [editingPrice, setEditingPrice] = useState(false);
  const qty = Number(item?.qty) || 0;
  const price = item ? Number(item.price) || 0 : listPrice;
  const step = (d: number) => onQty(String(Math.max(0, qty + d) || ""));
  return (
    <div className={`rounded-xl border-2 p-3 ${qty > 0 ? "border-olive/40 bg-olive/10" : "border-transparent bg-cream"}`}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="min-w-0 flex-1 basis-28">
          <p className="text-lg font-semibold text-ink [overflow-wrap:anywhere]">{title}</p>
          <p className="text-base text-ink/70">{price ? formatRupiah(price) : "belum ada harga"}</p>
        </div>
        <div className="ml-auto flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => step(-1)}
            disabled={qty === 0}
            aria-label={`Kurangi ${title}`}
            className="flex h-12 w-12 items-center justify-center rounded-xl border-2 border-brown/25 bg-cream-soft text-2xl text-ink disabled:opacity-30"
          >
            <FiMinus />
          </button>
          <input
            type="text"
            inputMode="numeric"
            value={item?.qty ?? ""}
            onChange={(e) => onQty(digits(e.target.value, 6))}
            onFocus={(e) => e.currentTarget.select()}
            placeholder="0"
            aria-label={`Jumlah ${title}`}
            className="h-12 w-16 rounded-xl border-2 border-brown/25 bg-white text-center text-xl font-semibold text-ink outline-none focus:border-terracotta"
          />
          <button
            type="button"
            onClick={() => step(1)}
            aria-label={`Tambah ${title}`}
            className="flex h-12 w-12 items-center justify-center rounded-xl bg-olive text-2xl text-white"
          >
            <FiPlus />
          </button>
        </div>
      </div>
      {qty > 0 ? (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-x-2">
          <span className="min-w-0 text-base text-ink/80 [overflow-wrap:anywhere]">
            Subtotal <span className="font-semibold text-ink tabular-nums">{formatRupiah(qty * price)}</span>
          </span>
          {!editingPrice && (
            <button type="button" onClick={() => setEditingPrice(true)} className="min-h-10 px-1 text-base font-medium text-terracotta underline underline-offset-4">
              Ubah harga
            </button>
          )}
        </div>
      ) : (
        <p className="mt-2 text-base text-ink/70">Tidak ikut di nota (jumlah 0)</p>
      )}
      {warning && <Note text={warning} />}
      {(editingPrice || (qty > 0 && !price)) && (
        <label className="mt-2 block">
          <span className="text-base text-ink/70">Harga satuan (Rp)</span>
          <input
            type="text"
            inputMode="numeric"
            value={item?.price ?? String(listPrice || "")}
            onChange={(e) => onPrice(digits(e.target.value))}
            aria-label={`Harga ${title}`}
            className="mt-1 min-h-12 w-full rounded-xl border-2 border-brown/25 bg-white px-3 text-lg text-ink outline-none focus:border-terracotta"
          />
        </label>
      )}
    </div>
  );
}
