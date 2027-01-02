"use client";

// "Catat pengeluaran": one short screen, made like the new nota for older
// users. What for → what was bought → how much. A stock material is picked from
// a list and becomes a purchase, so its stock goes up as well (lib/cashbook).

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FiCheck, FiPlus } from "react-icons/fi";
import { saveExpense } from "@/app/admin/cashbook/actions";
import { addMovement } from "@/app/admin/materials/actions";
import type { StockMaterial } from "@/components/Admin/CashEntryForm";
import HppTag, { NotInHpp } from "@/components/Admin/HppTag";
import { DateRow, ENTRY_BAR, ENTRY_CARD, EntryHeader } from "@/components/Admin/ui/EntryScreen";
import { useRequestKey } from "@/components/Admin/use-request-key";
import { buttonClass } from "@/components/Button";
import Select from "@/components/Select";
import Spinner from "@/components/Spinner";
import { MATERIAL_KEY, type CashCategory, type Suggestion } from "@/lib/cashbook";
import { formatRupiah } from "@/lib/flavors";
import { GAS_NAME, bottlePrice, isGasPurchase } from "@/lib/gas-cost";
import { formatQty } from "@/lib/materials";

const GAS = "gas"; // its price per bottle goes into the HPP (lib/gas-cost)
const OTHER = "other"; // bought for production, but not one of the stock materials
const field =
  "min-h-14 w-full rounded-2xl border border-brown/15 bg-cream-soft px-4 text-lg text-ink outline-none placeholder:text-ink/45 focus:border-terracotta focus-visible:outline-0!";
const label = "mb-1.5 block px-1 text-lg font-semibold text-ink";
const digits = (s: string) => s.replace(/\D/g, "").replace(/^0+/, "").slice(0, 10);
const decimal = (s: string) => Number(s.replace(",", "."));

type Saved = { name: string; brand: string; amount: number; stock: string | null; bottle: number | null };

// Written before: one tap instead of typing.
function Chips({ label, items, onPick }: { label: string; items: string[]; onPick: (v: string) => void }) {
  return (
    <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label={label}>
      {items.map((v) => (
        <button
          key={v}
          type="button"
          onClick={() => onPick(v)}
          className="min-h-11 rounded-full border border-brown/15 bg-white px-4 text-base font-medium text-ink active:bg-cream-soft [overflow-wrap:anywhere]"
        >
          {v}
        </button>
      ))}
    </div>
  );
}

export default function ExpenseMobile({
  categories,
  suggestions,
  materials,
  gasBatches,
  defaultDate,
  maxDate,
}: {
  categories: CashCategory[]; // the ones in use
  suggestions: Suggestion[];
  materials: StockMaterial[];
  gasBatches: number | null; // recipes per bottle, null until filled in
  defaultDate: string;
  maxDate: string | null;
}) {
  const router = useRouter();
  const request = useRequestKey();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<Saved | null>(null);
  const [date, setDate] = useState(defaultDate);
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [materialId, setMaterialId] = useState("");
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [qty, setQty] = useState("");
  const [brand, setBrand] = useState(""); // stock materials only
  const [note, setNote] = useState("");
  const [more, setMore] = useState(false);

  const category = categories.find((c) => c.id === categoryId);
  const fromStock = category?.key === MATERIAL_KEY;
  const material = fromStock ? materials.find((m) => String(m.id) === materialId) : undefined;
  const typeName = !!category && (!fromStock || materialId === OTHER);
  const gas = fromStock && (materialId === GAS || (typeName && isGasPurchase(name)));
  const unit = material?.unit ?? (gas ? "tabung" : null); // the quantity must be filled in
  // Someone who keeps gas as a stock material buys it as that.
  const offerGas = !materials.some((m) => isGasPurchase(m.name));
  const known = suggestions.filter((s) => s.categoryId === categoryId).slice(0, 4);

  function choose(id: number) {
    if (id === categoryId) return;
    setCategoryId(id);
    setMaterialId("");
    setBrand("");
    setName("");
    setError(null);
  }

  function again() {
    request.next();
    setSaved(null);
    setCategoryId(null);
    setMaterialId("");
    setName("");
    setAmount("");
    setQty("");
    setBrand("");
    setNote("");
    setMore(false);
    window.scrollTo({ top: 0 });
  }

  function leave() {
    if ((name.trim() || amount || qty || brand.trim()) && !window.confirm("Batalkan catatan ini? Isinya akan hilang.")) return;
    if (window.history.length > 1) router.back();
    else router.replace("/admin");
  }

  function save(e: React.FormEvent) {
    e.preventDefault();
    if (pending) return;
    const total = Number(amount);
    const count = qty.trim() ? decimal(qty) : null;
    const what = material ? material.name : gas ? GAS_NAME : name.trim();
    if (!category) return setError("Pilih dulu untuk apa.");
    if (!what) return setError(fromStock && !materialId ? "Pilih dulu bahannya." : "Isi dulu beli atau bayar apa.");
    if (count !== null && !(count > 0)) return setError("Jumlah barangnya belum benar.");
    if (unit && count === null) return setError(`Isi berapa ${unit} ${what} yang dibeli.`);
    if (!(total > 0)) return setError("Isi berapa rupiah yang dibayar.");
    setError(null);
    start(async () => {
      try {
        const res = material
          ? await addMovement(material.id, { type: "BELI", date, qty: count!, totalPrice: total, brand: brand.trim(), supplier: "", note: note.trim(), requestKey: request.key() })
          : await saveExpense({ date, categoryId: category.id, name: what, qty: count, unitPrice: null, amount: total, note: note.trim(), requestKey: request.key() });
        if (!res.ok) return setError(res.error ?? "Gagal menyimpan.");
        router.refresh();
        setSaved({ name: what, brand: material ? brand.trim() : "", amount: total, stock: material ? `Stok bertambah ${formatQty(count!)} ${material.unit}` : null, bottle: gas ? bottlePrice({ qty: count, unitPrice: null, amount: total }) : null });
        window.scrollTo({ top: 0 });
      } catch {
        setError("Koneksi bermasalah, belum tersimpan. Coba lagi.");
      }
    });
  }

  if (saved) {
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-3 rounded-2xl bg-olive/15 p-4">
          <span aria-hidden className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-olive text-2xl text-white">
            <FiCheck />
          </span>
          <p role="status" className="text-2xl font-semibold text-ink">
            Pengeluaran tersimpan
          </p>
        </div>
        <section className="admin-card p-5 text-center">
          <p className="text-xl font-semibold text-ink [overflow-wrap:anywhere]">{saved.name}</p>
          {saved.brand && <p className="text-lg text-ink/75 [overflow-wrap:anywhere]">{saved.brand}</p>}
          <p className="mt-1 text-3xl font-bold text-ink tabular-nums [overflow-wrap:anywhere]">{formatRupiah(saved.amount)}</p>
          {saved.stock && <p className="mt-2 text-lg font-medium text-olive">{saved.stock}</p>}
          {saved.bottle !== null && (
            <p className="mt-2 text-lg font-medium text-olive">
              {formatRupiah(saved.bottle)} per tabung. HPP memakai harga pembelian gas terakhir.
            </p>
          )}
        </section>
        {saved.bottle !== null && !gasBatches && (
          <div className="rounded-2xl bg-gold/15 p-4">
            <p className="text-lg text-ink">Supaya harga ini masuk HPP, isi sekali saja: 1 tabung cukup untuk berapa resep.</p>
            <Link href="/admin/recipes?tab=costs" className={buttonClass({ variant: "secondary", size: "lg", className: "mt-3" })}>
              Isi jumlah resep
            </Link>
          </div>
        )}
        <button type="button" onClick={again} className={buttonClass({ size: "lg" })}>
          <FiPlus /> Catat pengeluaran lagi
        </button>
        <Link href={`/admin/cashbook?m=${date.slice(0, 7)}`} className={buttonClass({ variant: "secondary", size: "lg" })}>
          Lihat Buku Kas
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={save} onChange={() => setError(null)} noValidate className="pb-6" data-hide-tabbar>
      <EntryHeader title="Pengeluaran baru" onLeave={leave} />
      <fieldset disabled={pending} className={`${ENTRY_CARD} space-y-4`}>
        <DateRow label="Tanggal pengeluaran" value={date} max={maxDate ?? undefined} onChange={setDate} />

        <div role="radiogroup" aria-labelledby="expense-for">
          <p id="expense-for" className={label}>
            Untuk apa?
          </p>
          <div className="grid grid-cols-2 gap-2">
            {categories.map((c) => {
              const on = c.id === categoryId;
              const hpp = c.key === MATERIAL_KEY; // on a row of its own, with the tag
              return (
                <button
                  key={c.id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => choose(c.id)}
                  className={`${hpp ? "col-span-2 flex flex-wrap items-center justify-center gap-x-3 gap-y-1" : ""} min-h-14 rounded-2xl border px-2 py-1.5 text-base leading-tight font-medium transition [overflow-wrap:anywhere] ${
                    on ? "border-ink bg-ink text-cream" : "border-brown/15 bg-cream-soft text-ink active:bg-cream"
                  }`}
                >
                  {c.name}
                  {hpp && <HppTag on={on} />}
                </button>
              );
            })}
          </div>
        </div>

        {fromStock && (
          <div>
            <p className={label}>Bahan apa?</p>
            <Select
              label="Bahan apa?"
              placeholder="Pilih bahan"
              className="[&>button]:min-h-14 [&>button]:rounded-2xl [&>button]:px-4 [&>button]:text-lg"
              value={materialId}
              onChange={(v) => {
                setMaterialId(v);
                setBrand("");
                setError(null);
              }}
              options={[
                ...(offerGas ? [{ value: GAS, label: GAS_NAME }] : []),
                ...materials.map((m) => ({ value: String(m.id), label: m.name })),
                { value: OTHER, label: "Tidak ada di daftar (tulis sendiri)" },
              ]}
            />
          </div>
        )}

        {typeName && (
          <div>
            <label htmlFor="expense-name" className={label}>
              Beli atau bayar apa?
            </label>
            <input id="expense-name" value={name} maxLength={120} autoComplete="off" onChange={(e) => setName(e.target.value)} placeholder="Tulis barang atau keperluan" className={field} />
            {!name && known.length > 0 && (
              <Chips
                label="Yang pernah dicatat"
                items={known.map((s) => s.name)}
                onPick={(v) => {
                  setName(v);
                  setError(null);
                }}
              />
            )}
          </div>
        )}

        {material && (
          <div>
            <label htmlFor="expense-brand" className={label}>
              Merek (boleh kosong)
            </label>
            <input id="expense-brand" value={brand} maxLength={120} autoComplete="off" onChange={(e) => setBrand(e.target.value)} placeholder="Tulis mereknya" className={field} />
            {!brand && material.brands.length > 0 && <Chips label="Merek yang pernah dibeli" items={material.brands} onPick={setBrand} />}
          </div>
        )}

        {fromStock && typeName && !gas && <NotInHpp />}

        {(material || gas || typeName) && (
          <>
            {(unit || more) && (
              <div>
                <label htmlFor="expense-qty" className={label}>
                  {unit ? `Berapa ${unit}?` : "Berapa banyak? (boleh kosong)"}
                </label>
                <input id="expense-qty" value={qty} inputMode="decimal" autoComplete="off" onChange={(e) => setQty(e.target.value.replace(/[^\d.,]/g, "").slice(0, 10))} placeholder="0" className={field} />
              </div>
            )}
            <div>
              <label htmlFor="expense-amount" className={label}>
                Total dibayar
              </label>
              <div className="relative">
                <span aria-hidden className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-xl font-semibold text-ink/60">
                  Rp
                </span>
                <input
                  id="expense-amount"
                  value={amount ? Number(amount).toLocaleString("id-ID") : ""}
                  inputMode="numeric"
                  autoComplete="off"
                  onChange={(e) => setAmount(digits(e.target.value))}
                  placeholder="0"
                  className={`${field} min-h-16 pl-13 text-2xl font-bold tabular-nums`}
                />
              </div>
            </div>
            {more ? (
              <div>
                <label htmlFor="expense-note" className={label}>
                  Catatan (boleh kosong)
                </label>
                <input id="expense-note" value={note} maxLength={200} autoComplete="off" onChange={(e) => setNote(e.target.value)} className={field} />
              </div>
            ) : (
              <button type="button" onClick={() => setMore(true)} className="-mb-2 flex min-h-12 w-full items-center justify-center gap-1.5 rounded-xl text-lg font-semibold text-ink/75 active:bg-cream-soft">
                <FiPlus aria-hidden /> {unit ? "Tambah catatan" : "Tambah jumlah atau catatan"}
              </button>
            )}
          </>
        )}
      </fieldset>

      <div className={ENTRY_BAR}>
        <div role="alert">{error && <p className="rounded-xl bg-rose-50 p-3 text-lg font-medium text-rose-800">{error}</p>}</div>
        <button type="submit" disabled={pending} className={buttonClass({ size: "lg", className: "min-h-16 text-xl shadow-lg" })}>
          {pending ? <Spinner className="h-5 w-5" /> : <FiCheck />} Simpan
        </button>
      </div>
    </form>
  );
}
