"use client";

// The phone screen of "Nota": built for older users. Big text, big buttons
// with words (not just icons), one thing per screen. A day's receipts, and a
// new receipt in three steps: shop → products → payment.

import { useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FiCheck, FiChevronLeft, FiChevronRight, FiMinus, FiPlus } from "react-icons/fi";
import { formatRupiah } from "@/lib/flavors";
import { todayWib } from "@/lib/materials";
import { defaultEntryDate, isDateInMonth, maxEntryDate, monthOf, monthRange } from "@/lib/sales-month";
import {
  debtFor,
  draftFromLines,
  draftTotals,
  itemKey,
  linesFromDraft,
  payModeOf,
  recentShops,
  shopKey,
  type DraftItems,
  type PayMode,
} from "@/lib/nota";
import { deleteReceipt, saveReceipt } from "@/app/admin/sales/actions";
import PaymentForm, { PaymentList } from "@/components/Admin/PaymentForm";
import type { Receipt } from "@/components/Admin/SalesEntryManager";
import Spinner from "@/components/Spinner";

type Props = {
  year: number;
  month: number;
  receipts: Receipt[];
  flavors: { id: string; name: string }[];
  sizes: string[];
  prices: Record<string, number>; // "flavorId|size" -> price
  customers: string[];
  customerPrices: Record<string, Record<string, number>>; // shop key -> "flavorId|size" -> price (group + special)
  priceNotes?: Record<string, string>; // shop key -> "Pakai harga Kulakan"
  autoSync?: boolean;
  initialDate?: string;
};

type Saved = { customer: string; total: number; debt: number; date: string };
type View =
  | { kind: "list" }
  | { kind: "detail"; id: number }
  | { kind: "form"; editId: number | null; date: string }
  | { kind: "done"; saved: Saved };

// Shared look: large, high-contrast, easy to hit.
const bigPrimary =
  "inline-flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-terracotta px-5 text-lg font-semibold text-white shadow-sm transition active:scale-[0.98] disabled:opacity-50";
const bigSecondary =
  "inline-flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl border-2 border-brown/25 bg-cream-soft px-5 text-lg font-semibold text-ink transition active:scale-[0.98] disabled:opacity-50";
const bigInput =
  "min-h-14 w-full rounded-2xl border-2 border-brown/25 bg-cream-soft px-4 text-xl text-ink outline-none focus:border-terracotta";
const card = "rounded-2xl border border-brown/15 bg-cream p-4";

const sum = (items: { amount: number }[]) => items.reduce((s, x) => s + x.amount, 0);
const paidOf = (r: Receipt) => r.payments.reduce((s, p) => s + p.amount, 0);
const owedOf = (r: Receipt) => Math.max(0, r.debt - paidOf(r));
const longDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const shiftDay = (iso: string, delta: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + delta * 86_400_000).toISOString().slice(0, 10);
const digits = (s: string, max = 9) => s.replace(/\D/g, "").replace(/^0+(?=\d)/, "").slice(0, max);

export default function NotaMobile(props: Props) {
  const { year, month, receipts, flavors, sizes, prices, customers, customerPrices, priceNotes = {}, autoSync, initialDate } = props;
  const ym = { year, month };
  const router = useRouter();
  const maxDate = maxEntryDate();
  const today = todayWib();
  const [day, setDay] = useState(() => initialDate ?? defaultEntryDate(ym));
  const [view, setView] = useState<View>({ kind: "list" });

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
  const catalog = { flavors, sizes, priceOf, customers, customerPrices, priceNotes };

  if (view.kind === "form") {
    const editing = view.editId ? receipts.find((r) => r.id === view.editId) ?? null : null;
    return (
      <NotaForm
        key={view.editId ?? `new-${view.date}`}
        ym={ym}
        date={view.date}
        editing={editing}
        receipts={receipts}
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
        <div className={`${card} py-8 text-center`}>
          <span className="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-full bg-olive text-3xl text-white">
            <FiCheck />
          </span>
          <p className="text-2xl font-semibold text-ink">Nota tersimpan</p>
          <p className="mt-2 text-lg text-ink/80">{saved.customer || "Tanpa nama toko"}</p>
          <p className="mt-1 text-3xl font-bold text-ink min-w-0 tabular-nums [overflow-wrap:anywhere]">{formatRupiah(saved.total)}</p>
          <p className={`mt-2 text-lg font-medium ${saved.debt > 0 ? "text-rose-700" : "text-olive"}`}>
            {saved.debt > 0 ? `Belum lunas, utang ${formatRupiah(saved.debt)}` : "Lunas"}
          </p>
        </div>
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
    <div className="space-y-4">
      <section className={card}>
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
          <label className="min-w-0 flex-1">
            <span className="sr-only">Pilih tanggal</span>
            <input
              type="date"
              value={day}
              max={maxDate ?? undefined}
              onChange={(e) => openDay(e.target.value)}
              className="min-h-12 w-full rounded-xl border-2 border-brown/20 bg-cream-soft px-3 text-lg text-ink"
            />
          </label>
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

      <button type="button" onClick={() => go({ kind: "form", editId: null, date: day })} className={`${bigPrimary} min-h-16 text-xl`}>
        <FiPlus className="text-2xl" /> Buat nota baru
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
                  className="block w-full rounded-2xl border-2 border-brown/15 bg-cream p-4 text-left transition active:scale-[0.99] active:bg-cream-soft"
                >
                  <div className="flex flex-wrap items-start justify-between gap-x-3">
                    <p className={`min-w-0 text-xl font-semibold [overflow-wrap:anywhere] ${r.customer ? "text-ink" : "text-ink/60 italic"}`}>
                      {r.customer || "Tanpa nama toko"}
                    </p>
                    <p className="ml-auto text-xl font-bold text-ink min-w-0 tabular-nums [overflow-wrap:anywhere]">{formatRupiah(sum(r.lines))}</p>
                  </div>
                  <p className="mt-1 line-clamp-2 text-base text-ink/75">{r.lines.map((l) => `${l.flavor} ${l.size} ×${l.qty}`).join(", ")}</p>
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
  );
}

// ---- one receipt ---------------------------------------------------------------

function NotaDetail({
  receipt: r,
  canEdit,
  onBack,
  onEdit,
  onChanged,
  onDeleted,
}: {
  receipt: Receipt;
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

      <section className={card}>
        <p className="text-base text-ink/70">
          Nota No. {r.no}
          {r.date ? ` · ${longDate(r.date)}` : ""}
        </p>
        <p className={`mt-1 text-2xl font-semibold [overflow-wrap:anywhere] ${r.customer ? "text-ink" : "text-ink/60 italic"}`}>
          {r.customer || "Tanpa nama toko"}
        </p>
        <ul className="mt-4 divide-y divide-brown/10 border-y border-brown/10">
          {r.lines.map((l) => (
            <li key={l.id} className="flex flex-wrap items-center justify-between gap-x-3 py-3">
              <div className="min-w-0">
                <p className="text-lg font-medium text-ink">
                  {l.flavor} {l.size}
                </p>
                <p className="text-base text-ink/70">
                  {l.qty} × {formatRupiah(l.unitPrice)}
                </p>
              </div>
              <p className="ml-auto text-lg font-semibold text-ink min-w-0 tabular-nums [overflow-wrap:anywhere]">{formatRupiah(l.amount)}</p>
            </li>
          ))}
        </ul>
        <div className="mt-3 flex flex-wrap items-baseline justify-between gap-x-3">
          <span className="text-lg text-ink/80">Total</span>
          <span className="ml-auto text-3xl font-bold text-ink min-w-0 tabular-nums [overflow-wrap:anywhere]">{formatRupiah(total)}</span>
        </div>
        {r.note && <p className="mt-3 rounded-xl bg-cream-soft p-3 text-base text-ink/80">{r.note}</p>}
      </section>

      <section className={`rounded-2xl border-2 p-4 ${owed > 0 ? "border-rose-200 bg-rose-50" : "border-olive/30 bg-olive/10"}`}>
        {owed > 0 ? (
          <>
            <p className="text-lg font-semibold text-rose-800">Belum lunas</p>
            <p className="text-2xl font-bold text-rose-800 min-w-0 tabular-nums [overflow-wrap:anywhere]">Sisa utang {formatRupiah(owed)}</p>
            {paidOf(r) > 0 && <p className="text-base text-rose-800/80">dari utang awal {formatRupiah(r.debt)}</p>}
          </>
        ) : (
          <p className="text-xl font-semibold text-olive">{r.debt > 0 ? "Utang sudah lunas" : "Lunas"}</p>
        )}
        {r.payments.length > 0 && (
          <div className="mt-3">
            <PaymentList payments={r.payments} onChanged={onChanged} />
          </div>
        )}
      </section>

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
        className="inline-flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl border-2 border-red-300 bg-white/60 px-5 text-lg font-semibold text-red-700 transition active:scale-[0.98] disabled:opacity-50"
      >
        {pending && <Spinner className="h-5 w-5" />} Hapus nota
      </button>
      {error && <p className="rounded-xl bg-rose-50 p-3 text-lg text-rose-800">{error}</p>}
    </div>
  );
}

// ---- new / edit receipt in three steps -------------------------------------------

type Catalog = {
  flavors: { id: string; name: string }[];
  sizes: string[];
  priceOf: (flavorId: string, size: string, shop: string) => number;
  customers: string[];
  customerPrices: Record<string, Record<string, number>>;
  priceNotes: Record<string, string>;
};

const STEPS = ["Toko", "Barang", "Bayar"];

// Cards for the flavours already on the receipt (catalog order), or one empty card.
function cardsFor(items: DraftItems, flavorIds: string[]): (string | null)[] {
  const used = new Set(Object.entries(items).filter(([, i]) => Number(i.qty) > 0).map(([k]) => k.split("|")[0]));
  const list = flavorIds.filter((id) => used.has(id));
  return list.length ? list : [null];
}

function NotaForm({
  ym,
  date: startDate,
  editing,
  receipts,
  catalog,
  maxDate,
  onCancel,
  onSaved,
}: {
  ym: { year: number; month: number };
  date: string;
  editing: Receipt | null;
  receipts: Receipt[];
  catalog: Catalog;
  maxDate: string | null;
  onCancel: () => void;
  onSaved: (saved: Saved) => void;
}) {
  const { flavors, sizes, priceOf, customers, customerPrices, priceNotes } = catalog;
  const flavorIds = flavors.map((f) => f.id);
  const editTotal = editing ? sum(editing.lines) : 0;
  const editPaid = editing ? paidOf(editing) : 0;

  const [step, setStep] = useState(1);
  const [date, setDate] = useState(startDate);
  const [changingDate, setChangingDate] = useState(false);
  const [customer, setCustomer] = useState(editing?.customer ?? "");
  const [items, setItems] = useState<DraftItems>(() => (editing && draftFromLines(editing.lines, flavorIds, sizes)) || {});
  // Step 2 shows one card per flavour on the receipt; null = a card still
  // waiting for its flavour to be picked. Starts with a single card.
  const [cards, setCards] = useState<(string | null)[]>(() => cardsFor(items, flavorIds));
  const [payMode, setPayMode] = useState<PayMode>(editing ? payModeOf(editing.debt, editTotal) : "LUNAS");
  const [paidText, setPaidText] = useState(editing && editing.debt > 0 && editing.debt < editTotal ? String(editTotal - editing.debt) : "");
  const [note, setNote] = useState(editing?.note ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const topRef = useRef<HTMLDivElement>(null);

  const totals = draftTotals(items);
  const debt = debtFor(payMode, totals.amount, Number(paidText) || 0);
  const special = customerPrices[shopKey(customer)];
  const priceNote = priceNotes[shopKey(customer)];
  // Editing keeps the receipt in its month (it belongs to that month's report).
  const range = editing ? monthRange(ym) : null;
  const dateMax = range ? (maxDate && maxDate < range.last ? maxDate : range.last) : maxDate ?? undefined;

  const toStep = (n: number) => {
    setError(null);
    setStep(n);
    topRef.current?.scrollIntoView({ block: "start" });
    window.scrollTo({ top: 0 });
  };

  // Lines on the automatic price follow the shop's prices.
  function pickCustomer(name: string) {
    setCustomer(name);
    setItems((all) => {
      const nextItems: DraftItems = {};
      for (const [k, item] of Object.entries(all)) {
        const [flavorId, size] = k.split("|");
        nextItems[k] = item.touched ? item : { ...item, price: String(priceOf(flavorId, size, name)) };
      }
      return nextItems;
    });
  }

  function setQty(flavorId: string, size: string, qty: string) {
    const k = itemKey(flavorId, size);
    setItems((all) => {
      const old = all[k];
      return { ...all, [k]: { qty, price: old?.touched ? old.price : String(priceOf(flavorId, size, customer)), touched: old?.touched ?? false } };
    });
  }

  function setPrice(flavorId: string, size: string, price: string) {
    const k = itemKey(flavorId, size);
    setItems((all) => ({ ...all, [k]: { qty: all[k]?.qty ?? "", price, touched: true } }));
  }

  // The shop's last receipt (in this month), to repeat the same order.
  const last = useMemo(() => {
    const k = shopKey(customer);
    if (!k) return null;
    return (
      receipts
        .filter((r) => r.id !== editing?.id && shopKey(r.customer) === k)
        .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "") || b.id - a.id)[0] ?? null
    );
  }, [customer, receipts, editing]);

  function repeatLast() {
    if (!last) return;
    const nextItems: DraftItems = {};
    for (const l of last.lines) {
      if (!l.flavorId || !sizes.includes(l.size)) continue;
      const k = itemKey(l.flavorId, l.size);
      const qty = (Number(nextItems[k]?.qty) || 0) + l.qty;
      nextItems[k] = { qty: String(qty), price: String(priceOf(l.flavorId, l.size, customer)), touched: false };
    }
    setItems(nextItems);
    setCards(cardsFor(nextItems, flavorIds));
    toStep(2);
  }

  const pcsOf = (flavorId: string) =>
    Object.entries(items).reduce((n, [k, item]) => (k.startsWith(`${flavorId}|`) ? n + (Number(item.qty) || 0) : n), 0);
  const dropItems = (flavorId: string) =>
    setItems((all) => Object.fromEntries(Object.entries(all).filter(([k]) => !k.startsWith(`${flavorId}|`))));
  const flavorName = (id: string) => flavors.find((f) => f.id === id)?.name ?? id;

  function addCard() {
    setCards((c) => [...c, null]);
    setTimeout(() => document.getElementById(`nota-card-${cards.length}`)?.scrollIntoView({ block: "center", behavior: "smooth" }), 50);
  }

  function pickFlavor(i: number, flavorId: string) {
    setCards((c) => c.map((x, j) => (j === i ? flavorId : x)));
  }

  // "Ganti rasa" (keep the card, pick again) or "Hapus" (remove the card).
  function clearCard(i: number, remove: boolean) {
    const flavorId = cards[i];
    if (flavorId) {
      if (pcsOf(flavorId) > 0 && !window.confirm(`${remove ? "Hapus" : "Ganti"} ${flavorName(flavorId)}? Jumlah yang sudah diisi akan dihapus.`)) return;
      dropItems(flavorId);
    }
    setCards((c) => {
      const next = remove ? c.filter((_, j) => j !== i) : c.map((x, j) => (j === i ? null : x));
      return next.length ? next : [null];
    });
  }

  function save() {
    setError(null);
    const lines = linesFromDraft(items, flavorIds, sizes);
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
        });
        if (!res.ok) setError(res.error ?? "Gagal menyimpan.");
        else onSaved({ customer: customer.trim(), total: totals.amount, debt, date });
      } catch {
        setError("Koneksi bermasalah. Coba lagi.");
      }
    });
  }

  // Suggestions: matching shops while typing, otherwise the latest ones.
  const typed = customer.trim().toLowerCase();
  const suggestions = typed
    ? customers.filter((c) => c.toLowerCase().includes(typed) && c.toLowerCase() !== typed).slice(0, 6)
    : recentShops(receipts);

  return (
    <div ref={topRef} className="space-y-4 pb-4">
      {/* Title + steps */}
      <div className={card}>
        <p className="text-2xl font-semibold text-ink">{editing ? "Ubah nota" : "Nota baru"}</p>
        <ol className="mt-3 grid grid-cols-3 gap-2" aria-label="Langkah">
          {STEPS.map((s, i) => {
            const n = i + 1;
            const state = n < step ? "done" : n === step ? "now" : "later";
            return (
              <li
                key={s}
                aria-current={state === "now" ? "step" : undefined}
                className={`flex items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-base font-semibold ${
                  state === "now" ? "bg-terracotta text-white" : state === "done" ? "bg-olive/15 text-olive" : "bg-cream-soft text-ink/50"
                }`}
              >
                {state === "done" ? <FiCheck /> : <span>{n}.</span>} {s}
              </li>
            );
          })}
        </ol>
      </div>

      {step === 1 && (
        <>
          <section className={card}>
            <p className="text-base font-medium text-ink/70">Tanggal</p>
            <p className="text-xl font-semibold text-ink">{longDate(date)}</p>
            {changingDate ? (
              <input
                type="date"
                aria-label="Tanggal nota"
                value={date}
                min={range?.first}
                max={dateMax}
                onChange={(e) => e.target.value && setDate(e.target.value)}
                className={`${bigInput} mt-3`}
              />
            ) : (
              <button type="button" onClick={() => setChangingDate(true)} className="mt-2 min-h-12 rounded-xl px-1 text-lg font-semibold text-terracotta underline underline-offset-4">
                Ganti tanggal
              </button>
            )}
          </section>

          <section className={card}>
            <label className="block">
              <span className="text-base font-medium text-ink/70">Nama toko</span>
              <input
                type="text"
                value={customer}
                maxLength={100}
                autoComplete="off"
                onChange={(e) => pickCustomer(e.target.value)}
                placeholder="Ketik nama toko"
                className={`${bigInput} mt-1`}
              />
            </label>
            {special && priceNote && <p className="mt-2 text-base font-medium text-olive">✓ {priceNote}</p>}
            {suggestions.length > 0 && (
              <div className="mt-3">
                <p className="mb-2 text-base text-ink/70">{typed ? "Pilih toko:" : "Toko terakhir:"}</p>
                <div className="flex flex-wrap gap-2">
                  {suggestions.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => pickCustomer(s)}
                      className="min-h-12 rounded-xl border-2 border-brown/20 bg-cream-soft px-4 text-lg text-ink active:bg-cream"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </section>

          {last && !editing && (
            <button type="button" onClick={repeatLast} className={`${bigSecondary} h-auto flex-col gap-0 py-3`}>
              <span>Ulangi pesanan terakhir</span>
              <span className="text-base font-normal text-ink/70">
                {last.date ? longDate(last.date) : "tanpa tanggal"} · {formatRupiah(sum(last.lines))}
              </span>
            </button>
          )}

          <div className="grid grid-cols-2 gap-3">
            <button type="button" onClick={onCancel} className={bigSecondary}>
              Batal
            </button>
            <button type="button" onClick={() => toStep(2)} className={bigPrimary}>
              Lanjut <FiChevronRight />
            </button>
          </div>
        </>
      )}

      {step === 2 && (
        <>
          <p className="px-1 text-lg text-ink/80">
            Toko: <span className="font-semibold text-ink">{customer.trim() || "tanpa nama"}</span>
          </p>
          {cards.map((flavorId, i) => {
            const taken = new Set(cards.filter((c, j): c is string => !!c && j !== i));
            if (!flavorId) {
              const choices = flavors.filter((f) => !taken.has(f.id));
              return (
                <section key={`pick-${i}`} id={`nota-card-${i}`} className="rounded-2xl border-2 border-dashed border-terracotta/50 bg-cream p-4">
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <p className="text-xl font-semibold text-ink">{cards.length > 1 ? `Item ${i + 1}: pilih rasa` : "Pilih rasa"}</p>
                    {cards.length > 1 && (
                      <button type="button" onClick={() => clearCard(i, true)} className="min-h-12 px-2 text-lg font-medium text-ink/70 underline underline-offset-4">
                        Batal
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {choices.map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => pickFlavor(i, f.id)}
                        className="min-h-14 rounded-xl border-2 border-brown/20 bg-cream-soft px-3 text-lg font-semibold text-ink active:bg-cream [overflow-wrap:anywhere]"
                      >
                        {f.name}
                      </button>
                    ))}
                  </div>
                </section>
              );
            }
            const priced = sizes.filter((s) => priceOf(flavorId, s, customer) > 0 || Number(items[itemKey(flavorId, s)]?.qty) > 0);
            const rows = priced.length ? priced : sizes;
            const pcs = pcsOf(flavorId);
            const name = flavorName(flavorId);
            return (
              <section
                key={flavorId}
                id={`nota-card-${i}`}
                className={`overflow-hidden rounded-2xl border-2 ${pcs ? "border-olive/50" : "border-brown/15"} bg-cream`}
              >
                <div className="flex items-center gap-2 px-4 pt-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-xl font-semibold text-ink [overflow-wrap:anywhere]">{name}</p>
                    <p className={`text-base font-medium ${pcs ? "text-olive" : "text-ink/60"}`}>{pcs ? `${pcs} pcs` : "Isi jumlahnya di bawah"}</p>
                  </div>
                  <button type="button" onClick={() => clearCard(i, false)} className="min-h-12 shrink-0 px-2 text-base font-medium text-terracotta underline underline-offset-4">
                    Ganti rasa
                  </button>
                  <button type="button" onClick={() => clearCard(i, true)} className="min-h-12 shrink-0 px-2 text-base font-medium text-red-700 underline underline-offset-4">
                    Hapus
                  </button>
                </div>
                <div className="space-y-2 p-3">
                  {rows.map((s) => (
                    <ItemRow
                      key={s}
                      label={`${name} ${s}`}
                      size={s}
                      item={items[itemKey(flavorId, s)]}
                      listPrice={priceOf(flavorId, s, customer)}
                      onQty={(q) => setQty(flavorId, s, q)}
                      onPrice={(p) => setPrice(flavorId, s, p)}
                    />
                  ))}
                </div>
              </section>
            );
          })}

          {cards.every(Boolean) && cards.length < flavors.length && (
            <button
              type="button"
              onClick={addCard}
              className="inline-flex min-h-16 w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-olive/60 bg-olive/5 px-5 text-xl font-semibold text-olive active:scale-[0.98]"
            >
              <FiPlus className="text-2xl" /> Tambah item
            </button>
          )}

          <div className="sticky bottom-0 -mx-4 space-y-3 border-t border-brown/15 bg-cream/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur">
            <div className="flex flex-wrap items-baseline justify-between gap-x-2">
              <span className="text-lg text-ink/80">Total ({totals.qty} pcs)</span>
              <span className="ml-auto text-2xl font-bold text-ink min-w-0 tabular-nums [overflow-wrap:anywhere]">{formatRupiah(totals.amount)}</span>
            </div>
            {error && <p className="text-lg font-medium text-rose-700">{error}</p>}
            <div className="grid grid-cols-2 gap-3">
              <button type="button" onClick={() => toStep(1)} className={bigSecondary}>
                <FiChevronLeft /> Kembali
              </button>
              <button
                type="button"
                onClick={() => (totals.qty > 0 ? toStep(3) : setError("Isi jumlah barang dulu."))}
                className={bigPrimary}
              >
                Lanjut <FiChevronRight />
              </button>
            </div>
          </div>
        </>
      )}

      {step === 3 && (
        <>
          <section className={card}>
            <p className="text-base text-ink/70">{longDate(date)}</p>
            <p className="text-xl font-semibold text-ink [overflow-wrap:anywhere]">{customer.trim() || "Tanpa nama toko"}</p>
            <ul className="mt-3 divide-y divide-brown/10 border-y border-brown/10">
              {linesFromDraft(items, flavorIds, sizes).map((l) => (
                <li key={itemKey(l.flavorId, l.sizeLabel)} className="flex flex-wrap items-center justify-between gap-x-3 py-2.5">
                  <div className="min-w-0">
                    <p className="text-lg text-ink">
                      {flavors.find((f) => f.id === l.flavorId)?.name} {l.sizeLabel}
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
              <span className="ml-auto text-3xl font-bold text-ink min-w-0 tabular-nums [overflow-wrap:anywhere]">{formatRupiah(totals.amount)}</span>
            </div>
          </section>

          <section className={card} role="radiogroup" aria-label="Pembayaran">
            <p className="mb-2 text-lg font-semibold text-ink">Pembayaran</p>
            <div className="space-y-2">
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
                    onClick={() => setPayMode(mode)}
                    className={`flex min-h-16 w-full items-center gap-3 rounded-2xl border-2 px-4 text-left transition ${
                      on ? "border-terracotta bg-terracotta/10" : "border-brown/20 bg-cream-soft"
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
            {editPaid > 0 && (
              <p className="mt-2 text-base text-ink/70">Sudah ada pembayaran utang {formatRupiah(editPaid)} untuk nota ini.</p>
            )}
          </section>

          <section className={card}>
            <label className="block">
              <span className="text-base font-medium text-ink/70">Keterangan (boleh kosong)</span>
              <input type="text" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} className={`${bigInput} mt-1 text-lg`} />
            </label>
          </section>

          {error && <p className="rounded-xl bg-rose-50 p-3 text-lg font-medium text-rose-800">{error}</p>}
          <button type="button" onClick={save} disabled={pending} className={`${bigPrimary} min-h-16 text-xl`}>
            {pending ? <Spinner className="h-6 w-6" /> : <FiCheck className="text-2xl" />} Simpan nota
          </button>
          <button type="button" onClick={() => toStep(2)} disabled={pending} className={bigSecondary}>
            <FiChevronLeft /> Kembali
          </button>
        </>
      )}
    </div>
  );
}

// One product (flavour + size): − / number / + and, once chosen, its price.
function ItemRow({
  label,
  size,
  item,
  listPrice,
  onQty,
  onPrice,
}: {
  label: string;
  size: string;
  item: { qty: string; price: string; touched: boolean } | undefined;
  listPrice: number;
  onQty: (qty: string) => void;
  onPrice: (price: string) => void;
}) {
  const [editingPrice, setEditingPrice] = useState(false);
  const qty = Number(item?.qty) || 0;
  const price = item ? Number(item.price) || 0 : listPrice;
  const step = (d: number) => onQty(String(Math.max(0, qty + d) || ""));
  return (
    <div className={`rounded-xl border-2 p-3 ${qty > 0 ? "border-olive/40 bg-olive/10" : "border-transparent bg-cream-soft"}`}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="min-w-0 flex-1 basis-24">
          <p className="text-lg font-semibold text-ink [overflow-wrap:anywhere]">{size}</p>
          <p className="text-base text-ink/70">{price ? formatRupiah(price) : "belum ada harga"}</p>
        </div>
        <div className="ml-auto flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => step(-1)}
            disabled={qty === 0}
            aria-label={`Kurangi ${label}`}
            className="flex h-12 w-12 items-center justify-center rounded-xl border-2 border-brown/25 bg-cream text-2xl text-ink disabled:opacity-30"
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
            aria-label={`Jumlah ${label}`}
            className="h-12 w-16 rounded-xl border-2 border-brown/25 bg-white text-center text-xl font-semibold text-ink outline-none focus:border-terracotta"
          />
          <button
            type="button"
            onClick={() => step(1)}
            aria-label={`Tambah ${label}`}
            className="flex h-12 w-12 items-center justify-center rounded-xl bg-olive text-2xl text-white"
          >
            <FiPlus />
          </button>
        </div>
      </div>
      {qty > 0 && (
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
      )}
      {(editingPrice || (qty > 0 && !price)) && (
        <label className="mt-2 block">
          <span className="text-base text-ink/70">Harga satuan (Rp)</span>
          <input
            type="text"
            inputMode="numeric"
            value={item?.price ?? String(listPrice || "")}
            onChange={(e) => onPrice(digits(e.target.value))}
            aria-label={`Harga ${label}`}
            className="mt-1 min-h-12 w-full rounded-xl border-2 border-brown/25 bg-white px-3 text-lg text-ink outline-none focus:border-terracotta"
          />
        </label>
      )}
    </div>
  );
}
