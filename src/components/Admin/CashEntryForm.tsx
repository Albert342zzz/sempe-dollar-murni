"use client";

import { useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FiCheck, FiPlus } from "react-icons/fi";
import { saveExpense } from "@/app/admin/cashbook/actions";
import { addMovement } from "@/app/admin/materials/actions";
import { formatRupiah } from "@/lib/flavors";
import { GAS_NAME, isGasPurchase } from "@/lib/gas-cost";
import { formatQty } from "@/lib/materials";
import {
  MATERIAL_KEY,
  entryCategories,
  lineTotal,
  nameKey,
  type CashCategory,
  type CashEntry,
  type Suggestion,
} from "@/lib/cashbook";
import DatePicker from "@/components/DatePicker";
import Spinner from "@/components/Spinner";
import HppTag, { NotInHpp } from "./HppTag";
import { inputClass } from "./MaterialForms";
import { useRequestKey } from "@/components/Admin/use-request-key";
import { buttonClass } from "@/components/Button";

export type StockMaterial = { id: number; name: string; unit: string; brands: string[] }; // brands bought lately

const num = (v: string) => (v.trim() === "" ? null : Number(v));
const labelClass = "mb-1 block text-xs font-medium text-ink/70 max-md:text-base";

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

  const active = entryCategories(categories, entry?.categoryId);
  const [date, setDate] = useState(entry?.date ?? defaultDate);
  const [categoryId, setCategoryId] = useState(entry?.categoryId ?? active[0]?.id ?? 0);
  const [name, setName] = useState(entry?.name ?? "");
  const [qty, setQty] = useState(entry?.qty != null ? String(entry.qty) : "");
  const [unitPrice, setUnitPrice] = useState(entry?.unitPrice != null ? String(entry.unitPrice) : "");
  const [amount, setAmount] = useState(entry ? String(entry.amount) : "");
  const [amountTyped, setAmountTyped] = useState(!!entry);
  const [note, setNote] = useState(entry?.note ?? "");
  const [brand, setBrand] = useState(""); // stock purchases only
  const [toStock, setToStock] = useState(true);
  // Phones: the optional fields stay folded until asked for (or needed).
  const [more, setMore] = useState(!!entry && (entry.qty !== null || !!entry.note));

  const category = categories.find((c) => c.id === categoryId);
  const isMaterialCategory = category?.key === MATERIAL_KEY;
  // Typing a stock material's exact name records a purchase (stock + spending).
  const material =
    !entry && isMaterialCategory
      ? materials.find((m) => nameKey(m.name) === nameKey(name))
      : undefined;
  const stockMode = !!material && toStock;

  // The HPP needs the price of one bottle, so the number of bottles too.
  const gas = isMaterialCategory && !material && isGasPurchase(name);
  const unit = material?.unit ?? (gas ? "tabung" : null);

  const detail = more || !!unit;
  const optional = detail ? "" : "max-md:hidden";

  const q = num(qty);
  const p = num(unitPrice);
  const auto = lineTotal(q, p);
  const total = amountTyped ? num(amount) : auto ?? num(amount);

  const options = [
    ...(isMaterialCategory ? materials.map((m) => ({ value: m.name, label: `stok · ${m.unit}` })) : []),
    ...(isMaterialCategory && ![...materials, ...suggestions.filter((s) => s.categoryId === categoryId)].some((x) => isGasPurchase(x.name))
      ? [{ value: GAS_NAME, label: "per tabung" }]
      : []),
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
    setBrand("");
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

  const request = useRequestKey();

  function reset() {
    request.next();
    setName("");
    setQty("");
    setUnitPrice("");
    setAmount("");
    setAmountTyped(false);
    setNote("");
    setBrand("");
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
    if (gas && (q === null || q <= 0)) return setError("Isi jumlah tabung gasnya, supaya harga per tabungnya masuk HPP.");
    const label = name.trim();
    start(async () => {
      try {
        const res = stockMode
          ? await addMovement(material!.id, {
              type: "BELI",
              date,
              qty: q!,
              totalPrice: Math.round(total),
              brand: brand.trim(),
              supplier: "",
              note: note.trim(),
              requestKey: request.key(),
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
              requestKey: request.key(),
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
      <p className="text-base font-medium text-ink/70 md:hidden">Untuk apa?</p>
      <div className="gap-1.5 max-md:grid max-md:grid-cols-2 max-md:gap-2 md:flex md:flex-wrap" role="group" aria-label="Kategori">
        {active.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => setCategoryId(c.id)}
            aria-pressed={categoryId === c.id}
            className={`${c.key === MATERIAL_KEY ? "inline-flex flex-wrap items-center justify-center gap-1.5 max-md:col-span-2" : ""} cursor-pointer rounded-full border px-3 py-1 text-xs transition max-md:min-h-12 max-md:rounded-2xl max-md:border-2 max-md:text-base max-md:leading-tight max-md:font-medium ${
              categoryId === c.id
                ? "border-terracotta bg-terracotta text-white"
                : "border-brown/20 text-ink/70 hover:bg-cream-soft"
            }`}
          >
            {c.name}
            {c.key === MATERIAL_KEY && <HppTag on={categoryId === c.id} />}
          </button>
        ))}
      </div>
      {category?.hint && <p className="-mt-1 text-xs text-ink/50">Contoh: {category.hint}</p>}

      <fieldset disabled={pending} className="grid grid-cols-2 gap-3 sm:grid-cols-12">
        <label className="col-span-2 max-md:order-3 sm:col-span-3">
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
        <label className="col-span-2 max-md:order-1 sm:col-span-5">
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
        <label className={`max-md:order-6 sm:col-span-2 ${optional}`}>
          <span className={labelClass}>Jumlah{unit ? ` (${unit})` : ""}</span>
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
        <label className={`max-md:order-6 sm:col-span-2 ${optional}`}>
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
        <label className="col-span-2 max-md:order-2 sm:col-span-4">
          <span className={labelClass}>Total (Rp)</span>
          <input
            type="number"
            inputMode="numeric"
            min="1"
            step="1"
            required={auto === null}
            value={amountTyped || auto === null ? amount : String(auto)}
            onChange={(e) => {
              setAmount(e.target.value);
              setAmountTyped(e.target.value !== "");
            }}
            className={`${inputClass} max-md:min-h-14 max-md:text-2xl max-md:font-semibold`}
          />
          <span className="mt-1 block text-xs text-ink/50">
            {auto !== null && !amountTyped
              ? `${formatQty(q!)} × ${formatRupiah(p!)} = ${formatRupiah(auto)}`
              : total
                ? formatRupiah(Math.round(total))
                : "Total yang dibayar"}
          </span>
        </label>
        {!detail && (
          <button
            type="button"
            onClick={() => setMore(true)}
            className="col-span-2 flex min-h-11 items-center gap-2 text-left text-base font-semibold text-terracotta max-md:order-5 md:hidden"
          >
            <FiPlus /> Isi jumlah, harga satuan, atau catatan
          </button>
        )}
        {stockMode && (
          <label className="col-span-2 max-md:order-7 sm:col-span-3">
            <span className={labelClass}>Merek</span>
            <input maxLength={120} list={`${listId}-brand`} value={brand} onChange={(e) => setBrand(e.target.value)} placeholder="opsional" className={inputClass} />
            <datalist id={`${listId}-brand`}>
              {material!.brands.map((b) => (
                <option key={b} value={b} />
              ))}
            </datalist>
          </label>
        )}
        <label className={`col-span-2 max-md:order-7 ${optional} ${stockMode ? "sm:col-span-5" : "sm:col-span-8"}`}>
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

      {isMaterialCategory && name.trim() && !material && !gas && !materials.some((m) => nameKey(m.name) === nameKey(name)) && <NotInHpp />}

      {error && (
        <p role="alert" className="text-sm text-terracotta">
          {error}
        </p>
      )}
      {saved && !error && (
        <p role="status" className="flex items-center gap-2 text-sm text-olive max-md:rounded-xl max-md:bg-olive/10 max-md:p-3 max-md:text-base">
          <FiCheck className="shrink-0" /> {saved}
        </p>
      )}

      <div className="flex justify-end gap-2">
        {onCancel && (
          <button type="button" onClick={onCancel} disabled={pending} className={buttonClass({ variant: "secondary" })}>
            {saved ? "Selesai" : "Batal"}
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
