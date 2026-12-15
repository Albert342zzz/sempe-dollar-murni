"use client";

import { useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FiCheck, FiPlus } from "react-icons/fi";
import { saveExpense } from "@/app/admin/cashbook/actions";
import { addMovement } from "@/app/admin/materials/actions";
import { formatRupiah } from "@/lib/flavors";
import { formatQty } from "@/lib/materials";
import {
  MATERIAL_KEY,
  lineTotal,
  nameKey,
  type CashCategory,
  type CashEntry,
  type Suggestion,
} from "@/lib/cashbook";
import DatePicker from "@/components/DatePicker";
import Spinner from "@/components/Spinner";
import { inputClass } from "./MaterialForms";
import { buttonClass } from "@/components/Button";
import { AccountSelect, useAccounts } from "./AccountPicker";

export type StockMaterial = { id: number; name: string; unit: string };

const num = (v: string) => (v.trim() === "" ? null : Number(v));
const labelClass = "mb-1 block text-xs font-medium text-ink/70";

// Add a cash book entry (inline, stays open for the next one) or edit one.
export default function CashEntryForm({
  categories,
  suggestions,
  materials,
  defaultDate,
  maxDate,
  entry,
  onDone,
  onCancel,
}: {
  categories: CashCategory[];
  suggestions: Suggestion[];
  materials: StockMaterial[];
  defaultDate: string;
  maxDate: string | null;
  entry?: CashEntry; // edit mode
  onDone?: () => void;
  onCancel?: () => void;
}) {
  const router = useRouter();
  const listId = useId();
  const nameRef = useRef<HTMLInputElement>(null);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  const active = categories.filter((c) => !c.archived || c.id === entry?.categoryId);
  const [date, setDate] = useState(entry?.date ?? defaultDate);
  const [categoryId, setCategoryId] = useState(entry?.categoryId ?? active[0]?.id ?? 0);
  const [name, setName] = useState(entry?.name ?? "");
  const [qty, setQty] = useState(entry?.qty != null ? String(entry.qty) : "");
  const [unitPrice, setUnitPrice] = useState(entry?.unitPrice != null ? String(entry.unitPrice) : "");
  const [amount, setAmount] = useState(entry ? String(entry.amount) : "");
  const [amountTyped, setAmountTyped] = useState(!!entry);
  const [note, setNote] = useState(entry?.note ?? "");
  const [toStock, setToStock] = useState(true);
  const [accountId, setAccountId] = useState<number | null>(entry?.accountId ?? null);
  const manyAccounts = useAccounts().length > 1;

  const category = categories.find((c) => c.id === categoryId);
  const isMaterialCategory = category?.key === MATERIAL_KEY;
  // Typing a stock material's exact name records a purchase (stock + spending).
  const material =
    !entry && isMaterialCategory
      ? materials.find((m) => nameKey(m.name) === nameKey(name))
      : undefined;
  const stockMode = !!material && toStock;

  const q = num(qty);
  const p = num(unitPrice);
  const auto = lineTotal(q, p);
  const total = amountTyped ? num(amount) : auto ?? num(amount);

  const options = [
    ...(isMaterialCategory ? materials.map((m) => ({ value: m.name, label: `stok · ${m.unit}` })) : []),
    ...suggestions
      .filter((s) => s.categoryId === categoryId)
      .filter((s) => !(isMaterialCategory && materials.some((m) => nameKey(m.name) === nameKey(s.name))))
      .map((s) => ({
        value: s.name,
        label: s.unitPrice !== null ? `${formatRupiah(s.unitPrice)}/satuan` : formatRupiah(s.amount),
      })),
  ];

  function pickName(v: string) {
    setName(v);
    if (entry) return;
    const s = suggestions.find((x) => x.categoryId === categoryId && nameKey(x.name) === nameKey(v));
    if (!s) return;
    if (s.unitPrice !== null) {
      setUnitPrice(String(s.unitPrice));
      if (!amountTyped) setAmount("");
    } else if (!amountTyped && amount === "") {
      setAmount(String(s.amount));
    }
  }

  function reset() {
    setName("");
    setQty("");
    setUnitPrice("");
    setAmount("");
    setAmountTyped(false);
    setNote("");
    setToStock(true);
    nameRef.current?.focus();
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (pending) return;
    setError(null);
    setSaved(null);
    if (!categoryId) return setError("Pilih kategori dulu.");
    if (total === null || !Number.isFinite(total) || total <= 0) {
      return setError("Isi jumlah uangnya (atau jumlah × harga satuan).");
    }
    if (stockMode && (q === null || q <= 0)) {
      return setError(`Isi jumlah ${material!.name} (dalam ${material!.unit}) supaya stoknya bertambah.`);
    }
    const label = name.trim();
    start(async () => {
      try {
        const res = stockMode
          ? await addMovement(material!.id, {
              type: "BELI",
              date,
              qty: q!,
              totalPrice: Math.round(total),
              brand: "",
              supplier: "",
              note: note.trim(),
              accountId,
            })
          : await saveExpense({
              id: entry?.id,
              date,
              categoryId,
              name: label,
              qty: q,
              unitPrice: p === null ? null : Math.round(p),
              amount: Math.round(total),
              note,
              accountId,
            });
        if (!res.ok) {
          setError(res.error ?? "Gagal menyimpan.");
          return;
        }
        router.refresh();
        if (entry) onDone?.();
        else {
          setSaved(`${label} ${formatRupiah(Math.round(total))} tersimpan${stockMode ? " (stok bertambah)" : ""}.`);
          reset();
        }
      } catch {
        setError("Koneksi bermasalah. Coba lagi.");
      }
    });
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Kategori">
        {active.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => setCategoryId(c.id)}
            aria-pressed={categoryId === c.id}
            className={`cursor-pointer rounded-full border px-3 py-1 text-xs transition ${
              categoryId === c.id
                ? "border-terracotta bg-terracotta text-white"
                : "border-brown/20 text-ink/70 hover:bg-cream-soft"
            }`}
          >
            {c.name}
          </button>
        ))}
      </div>
      {category?.hint && <p className="-mt-1 text-xs text-ink/50">Contoh: {category.hint}</p>}

      <fieldset disabled={pending} className="grid grid-cols-2 gap-3 sm:grid-cols-12">
        <label className="col-span-2 sm:col-span-3">
          <span className={labelClass}>Tanggal</span>
          <DatePicker
            label="Tanggal"
            value={date}
            onChange={setDate}
            max={maxDate ?? undefined}
            minYear={+defaultDate.slice(0, 4) - 5}
            maxYear={maxDate ? +maxDate.slice(0, 4) : +defaultDate.slice(0, 4) + 1}
          />
        </label>
        <label className="col-span-2 sm:col-span-5">
          <span className={labelClass}>Nama barang / keperluan</span>
          <input
            ref={nameRef}
            required
            maxLength={120}
            list={listId}
            value={name}
            onChange={(e) => pickName(e.target.value)}
            placeholder={isMaterialCategory ? "mis. Gula Pasir, gas" : "mis. belanja, bensin"}
            className={inputClass}
          />
          <datalist id={listId}>
            {options.map((o) => (
              <option key={o.value} value={o.value} label={o.label} />
            ))}
          </datalist>
        </label>
        <label className="sm:col-span-2">
          <span className={labelClass}>Jumlah{material ? ` (${material.unit})` : ""}</span>
          <input
            type="number"
            min="0"
            step="0.001"
            value={qty}
            onChange={(e) => setQty(e.target.value)}
            placeholder="opsional"
            className={inputClass}
          />
        </label>
        <label className="sm:col-span-2">
          <span className={labelClass}>Harga satuan</span>
          <input
            type="number"
            min="0"
            step="1"
            value={unitPrice}
            onChange={(e) => setUnitPrice(e.target.value)}
            placeholder="opsional"
            className={inputClass}
          />
        </label>
        <label className="col-span-2 sm:col-span-4">
          <span className={labelClass}>Total (Rp)</span>
          <input
            type="number"
            min="1"
            step="1"
            required={auto === null}
            value={amountTyped || auto === null ? amount : String(auto)}
            onChange={(e) => {
              setAmount(e.target.value);
              setAmountTyped(e.target.value !== "");
            }}
            className={inputClass}
          />
          <span className="mt-1 block text-xs text-ink/50">
            {auto !== null && !amountTyped
              ? `${formatQty(q!)} × ${formatRupiah(p!)} = ${formatRupiah(auto)}`
              : total
                ? formatRupiah(Math.round(total))
                : "Total yang dibayar"}
          </span>
        </label>
        {manyAccounts && <AccountSelect label="Dibayar dari" value={accountId} onChange={setAccountId} className="col-span-2 sm:col-span-3" />}
        <label className={`col-span-2 ${manyAccounts ? "sm:col-span-5" : "sm:col-span-8"}`}>
          <span className={labelClass}>Catatan</span>
          <input
            maxLength={200}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="opsional"
            className={inputClass}
          />
        </label>
      </fieldset>

      {material && (
        <label className="flex items-start gap-2 rounded-xl bg-olive/10 px-3 py-2 text-sm text-ink/80">
          <input
            type="checkbox"
            checked={toStock}
            onChange={(e) => setToStock(e.target.checked)}
            className="mt-0.5 accent-terracotta"
          />
          <span>
            Catat sebagai pembelian stok <b>{material.name}</b>, jadi stok di Bahan Baku ikut
            bertambah dan harga rata-ratanya terhitung.
          </span>
        </label>
      )}

      {error && <p className="text-sm text-terracotta">{error}</p>}
      {saved && !error && <p className="text-sm text-olive">{saved}</p>}

      <div className="flex flex-wrap justify-end gap-2">
        {onCancel && (
          <button type="button" onClick={onCancel} disabled={pending} className={buttonClass({ variant: "secondary" })}>
            Batal
          </button>
        )}
        <button type="submit" disabled={pending} className={buttonClass()}>
          {pending ? <Spinner className="h-4 w-4" /> : entry ? <FiCheck /> : <FiPlus />}
          {entry ? "Simpan" : "Catat"}
        </button>
      </div>
    </form>
  );
}
