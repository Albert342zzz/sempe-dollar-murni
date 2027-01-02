"use client";

import { useRequestKey } from "@/components/Admin/use-request-key";
import { buttonClass } from "@/components/Button";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  FiCheck,
  FiClipboard,
  FiLayers,
  FiMinusCircle,
  FiShoppingCart,
  FiTrash2,
} from "react-icons/fi";
import Link from "next/link";
import {
  addMaterial,
  addMovement,
  purchaseImpact,
  updateMaterial,
  updateMovement,
  type PurchaseImpact,
} from "@/app/admin/materials/actions";
import { ChangeBadge, ImpactList } from "./PriceImpact";
import { formatRupiah } from "@/lib/flavors";
import { isWeight } from "@/lib/hpp";
import {
  MATERIAL_UNITS,
  PACK_NAMES,
  formatPacks,
  formatQty,
  packOf,
  type MaterialCategory,
  type MaterialStatus,
  type Movement,
  type MovementType,
} from "@/lib/materials";
import Modal from "@/components/Modal";
import Spinner from "@/components/Spinner";
import Select from "@/components/Select";
import DatePicker from "@/components/DatePicker";

export type MaterialInfo = {
  id: number;
  name: string;
  category: MaterialCategory;
  unit: string;
  minStock: number;
  archived: boolean;
  packName: string; // "karung"; "" when not used
  packSize: number | null; // `unit` per pack
  pieceGrams: number | null; // weight of one piece, see inStockUnit
};

export const inputClass =
  "min-h-11 w-full min-w-0 rounded-lg border border-brown/20 bg-cream-soft px-3 py-2 text-sm text-ink outline-none max-md:min-h-13 max-md:rounded-xl max-md:text-base transition focus:border-terracotta disabled:opacity-60";
const labelClass = "mb-1.5 block text-sm font-medium text-ink";


const STATUS: Record<MaterialStatus, { label: string; className: string }> = {
  AMAN: { label: "Aman", className: "bg-olive/15 text-olive" },
  MENIPIS: { label: "Menipis", className: "bg-gold/20 text-brown" },
  HABIS: { label: "Habis", className: "bg-red-100 text-red-700" },
};

export function StatusBadge({ status }: { status: MaterialStatus }) {
  const s = STATUS[status];
  return (
    <span
      className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${s.className}`}
    >
      {s.label}
    </span>
  );
}

export const MOVEMENT_LABEL: Record<MovementType, string> = {
  BELI: "Beli",
  PAKAI: "Dipakai",
  RUSAK: "Rusak/Terbuang",
  OPNAME: "Stok Opname",
};

const MOVEMENT_FORM: Record<
  MovementType,
  { title: string; qty: string; icon: React.ReactNode }
> = {
  BELI: { title: "Catat Pembelian", qty: "Jumlah dibeli", icon: <FiShoppingCart /> },
  PAKAI: { title: "Catat Pemakaian", qty: "Jumlah dipakai", icon: <FiMinusCircle /> },
  RUSAK: { title: "Catat Barang Rusak", qty: "Jumlah rusak", icon: <FiTrash2 /> },
  OPNAME: { title: "Stok Opname", qty: "Hasil hitung fisik", icon: <FiClipboard /> },
};

const num = (v: string) => (v.trim() === "" ? null : Number(v));

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className={labelClass}>{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-ink/50">{hint}</span>}
    </label>
  );
}

export function Footer({
  pending,
  error,
  onClose,
}: {
  pending: boolean;
  error: string | null;
  onClose: () => void;
}) {
  return (
    <>
      {error && <p className="mt-3 text-sm text-terracotta">{error}</p>}
      <div className="mt-6 flex justify-end gap-2">
        <button
          type="button"
          onClick={onClose}
          disabled={pending}
          className={buttonClass({ variant: "secondary" })}
        >
          Batal
        </button>
        <button type="submit" disabled={pending} className={buttonClass()}>
          {pending ? <Spinner className="h-4 w-4" /> : <FiCheck />}
          Simpan
        </button>
      </div>
    </>
  );
}

export function useSave(onClose: () => void) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  // `keepOpen`: saved, but the modal has more to show.
  function save(
    fn: () => Promise<{ ok: boolean; error?: string; keepOpen?: boolean }>
  ) {
    if (pending) return;
    setError(null);
    start(async () => {
      try {
        const res = await fn();
        if (!res.ok) {
          setError(res.error ?? "Gagal menyimpan.");
          return;
        }
        if (!res.keepOpen) onClose();
        router.refresh();
      } catch {
        setError("Koneksi bermasalah. Coba lagi.");
      }
    });
  }
  return { pending, error, setError, save };
}

// Add (no `material`) or edit a material.
export function MaterialModal({
  material,
  unitLocked = false,
  onClose,
}: {
  material?: MaterialInfo;
  unitLocked?: boolean;
  onClose: () => void;
}) {
  const { pending, error, save } = useSave(onClose);
  const [name, setName] = useState(material?.name ?? "");
  const [category, setCategory] = useState<MaterialCategory>(
    material?.category ?? "BAHAN"
  );
  const [unit, setUnit] = useState(material?.unit ?? "kg");
  const [minStock, setMinStock] = useState(String(material?.minStock ?? ""));
  const [stock, setStock] = useState("");
  const [value, setValue] = useState("");
  const [packName, setPackName] = useState(material?.packName ?? "");
  const [packSize, setPackSize] = useState(material?.packSize != null ? String(material.packSize) : "");
  const pack = packOf({ packName: packName.trim(), packSize: num(packSize) });
  const [pieceGrams, setPieceGrams] = useState(material?.pieceGrams != null ? String(material.pieceGrams) : "");

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const input = {
      name,
      category,
      unit,
      minStock: num(minStock) ?? 0,
      packName: packName.trim(),
      packSize: packName.trim() ? num(packSize) : null,
      pieceGrams: num(pieceGrams),
    };
    const opening = num(stock);
    save(() =>
      material
        ? updateMaterial(material.id, input)
        : addMaterial(
            input,
            opening ? { qty: opening, totalPrice: num(value) } : null
          )
    );
  }

  return (
    <Modal
      title={material ? "Edit Bahan" : "Tambah Bahan"}
      icon={<FiLayers />}
      onClose={onClose}
      dismissable={!pending}
    >
      <form onSubmit={submit}>
        <fieldset disabled={pending} className="space-y-4">
          <Field label="Nama Bahan">
            <input
              autoFocus
              required
              maxLength={60}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="mis. Tepung Terigu"
              className={inputClass}
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Kategori">
              <Select
                label="Kategori"
                value={category}
                onChange={(v) => setCategory(v as MaterialCategory)}
                options={[
                  { value: "BAHAN", label: "Bahan" },
                  { value: "KEMASAN", label: "Kemasan" },
                ]}
              />
            </Field>
            <Field
              label="Satuan"
              hint={unitLocked ? "Terkunci, sudah ada riwayat" : undefined}
            >
              <Select
                label="Satuan"
                value={unit}
                onChange={setUnit}
                disabled={unitLocked}
                options={MATERIAL_UNITS.map((u) => ({ value: u, label: u }))}
              />
            </Field>
          </div>
          <Field
            label={`Stok Minimum (${unit})`}
            hint="Ditandai Menipis jika sisa stok mencapai angka ini."
          >
            <input
              type="number"
              min="0"
              step="0.001"
              value={minStock}
              onChange={(e) => setMinStock(e.target.value)}
              placeholder="0"
              className={inputClass}
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Kemasan Beli" hint="Opsional, mis. karung">
              <input
                list="pack-names"
                maxLength={20}
                value={packName}
                onChange={(e) => setPackName(e.target.value)}
                placeholder="karung"
                className={inputClass}
              />
              <datalist id="pack-names">
                {PACK_NAMES.map((p) => (
                  <option key={p} value={p} />
                ))}
              </datalist>
            </Field>
            <Field
              label={`Isi per ${packName.trim() || "kemasan"} (${unit})`}
              hint={pack ? `mis. 100 ${unit} = ${formatPacks(100, unit, pack)}` : "Stok juga ditampilkan per kemasan."}
            >
              <input
                type="number"
                min="0.001"
                step="0.001"
                required={!!packName.trim()}
                value={packSize}
                onChange={(e) => setPackSize(e.target.value)}
                placeholder="25"
                className={inputClass}
              />
            </Field>
          </div>
          <Field
            label={`Berat 1 ${isWeight(unit) ? "pcs" : unit} (gram)`}
            hint={
              isWeight(unit)
                ? `Opsional. Isi kalau di resep ditulis per pcs, mis. telur dibeli per kg tapi resepnya 10 butir.`
                : `Opsional. Isi kalau di resep ditulis dalam kg, mis. kelapa. Timbang beberapa ${unit}, lalu ambil rata-ratanya.`
            }
          >
            <input
              type="number"
              inputMode="decimal"
              min="0.001"
              step="0.001"
              value={pieceGrams}
              onChange={(e) => setPieceGrams(e.target.value)}
              placeholder={isWeight(unit) ? "mis. 60" : "mis. 400"}
              className={inputClass}
            />
          </Field>
          {!material && (
            <div className="grid grid-cols-2 gap-3">
              <Field label={`Stok Saat Ini (${unit})`} hint="Opsional">
                <input
                  type="number"
                  min="0"
                  step="0.001"
                  value={stock}
                  onChange={(e) => setStock(e.target.value)}
                  placeholder="0"
                  className={inputClass}
                />
              </Field>
              <Field label="Total Nilainya (Rp)" hint="Opsional">
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                  placeholder="0"
                  className={inputClass}
                />
              </Field>
            </div>
          )}
        </fieldset>
        <Footer pending={pending} error={error} onClose={onClose} />
      </form>
    </Modal>
  );
}

// Record (or edit, when `movement` is given) a ledger entry. With several
// `materials`, the admin picks which one.
export function MovementModal({
  type,
  materials,
  movement,
  today,
  onClose,
}: {
  type: MovementType;
  materials: MaterialInfo[];
  movement?: Movement;
  today: string;
  onClose: () => void;
}) {
  const { pending, error, setError, save } = useSave(onClose);
  const [materialId, setMaterialId] = useState(
    materials.length === 1 ? materials[0].id : 0
  );
  const [date, setDate] = useState(movement?.date ?? today);
  const [qty, setQty] = useState(movement ? String(movement.qty) : "");
  const [total, setTotal] = useState(
    movement?.totalPrice != null ? String(movement.totalPrice) : ""
  );
  const [brand, setBrand] = useState(movement?.brand ?? "");
  const [supplier, setSupplier] = useState(movement?.supplier ?? "");
  const [note, setNote] = useState(movement?.note ?? "");
  const [impact, setImpact] = useState<PurchaseImpact | null>(null);
  const request = useRequestKey();

  const form = MOVEMENT_FORM[type];
  const chosen = materials.find((m) => m.id === materialId);
  const unit = chosen?.unit ?? "";
  const pack = chosen ? packOf(chosen) : null;
  // Quantities can be typed in packs ("2 karung"); stored in the base unit.
  const [inPacks, setInPacks] = useState(false);
  const typed = num(qty) ?? 0;
  const q = inPacks && pack ? Math.round(typed * pack.size * 1000) / 1000 : typed;
  const t = num(total);
  const isBuy = type === "BELI";
  // An opname only carries a value when it recorded opening stock.
  const hasPrice = isBuy || (type === "OPNAME" && movement?.totalPrice != null);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!materialId) {
      setError("Pilih bahan dulu.");
      return;
    }
    const input = {
      type,
      date,
      qty: q,
      totalPrice: hasPrice ? t : null,
      brand,
      supplier,
      note,
    };
    save(async () => {
      const res = movement
        ? await updateMovement(materialId, movement.id, input)
        : await addMovement(materialId, { ...input, requestKey: request.key() });
      if (!res.ok || !isBuy) return res;
      // A big price move: show which products it hits before closing.
      const found = await purchaseImpact(materialId).catch(() => null);
      if (!found) return res;
      setImpact(found);
      return { ok: true, keepOpen: true };
    });
  }

  if (impact) {
    return (
      <Modal title="Harga Bahan Berubah" icon={form.icon} onClose={onClose}>
        <p className="flex flex-wrap items-center gap-2 text-sm text-ink">
          <b>{impact.name}</b> <ChangeBadge change={impact.change} />
        </p>
        <p className="mt-1 text-sm text-ink/70">
          {formatRupiah(Math.round(impact.before))} →{" "}
          <b className="text-ink">{formatRupiah(Math.round(impact.after))}</b> per{" "}
          {impact.unit}, dibanding harga rata-rata stok sebelum pembelian ini.
        </p>
        <p className="mb-2 mt-4 text-xs font-medium uppercase tracking-wide text-ink/50">
          Perkiraan HPP &amp; margin pada harga beli terbaru
        </p>
        <ImpactList products={impact.products} limit={8} />
        <div className="mt-6 flex flex-wrap justify-end gap-2">
          <Link href="/admin/recipes" className={buttonClass({ variant: "secondary" })}>
            Lihat semua di Resep &amp; HPP
          </Link>
          <button type="button" onClick={onClose} className={buttonClass()}>
            <FiCheck /> Tutup
          </button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      title={movement ? `Edit: ${MOVEMENT_LABEL[type]}` : form.title}
      icon={form.icon}
      onClose={onClose}
      dismissable={!pending}
    >
      <form onSubmit={submit}>
        <fieldset disabled={pending} className="space-y-4">
          {materials.length > 1 && (
            <Field label="Bahan">
              <Select
                label="Bahan"
                required
                placeholder="Pilih bahan"
                value={materialId ? String(materialId) : ""}
                onChange={(v) => setMaterialId(Number(v))}
                options={materials.map((m) => ({ value: String(m.id), label: m.name }))}
              />
            </Field>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={isBuy ? "Tanggal Beli" : "Tanggal"}>
              <DatePicker
                label={isBuy ? "Tanggal Beli" : "Tanggal"}
                value={date}
                onChange={setDate}
                max={today}
                minYear={+today.slice(0, 4) - 5}
                maxYear={+today.slice(0, 4)}
              />
            </Field>
            <Field
              label={form.qty}
              hint={
                pack && typed > 0
                  ? inPacks
                    ? `= ${formatQty(q)} ${unit}`
                    : formatPacks(q, unit, pack) ?? undefined
                  : undefined
              }
            >
              <span className="flex gap-2">
                <input
                  type="number"
                  required
                  min={type === "OPNAME" ? "0" : "0.001"}
                  step="0.001"
                  value={qty}
                  onChange={(e) => setQty(e.target.value)}
                  className={inputClass}
                />
                {pack ? (
                  <Select
                    label="Satuan jumlah"
                    value={inPacks ? "pack" : "unit"}
                    onChange={(v) => {
                      // Keep the same amount when switching between kg and packs.
                      const next = v === "pack";
                      if (next !== inPacks && typed > 0) {
                        const base = inPacks ? typed * pack.size : typed;
                        setQty(String(Math.round((next ? base / pack.size : base) * 1000) / 1000));
                      }
                      setInPacks(next);
                    }}
                    options={[
                      { value: "unit", label: unit },
                      { value: "pack", label: pack.name },
                    ]}
                    className="w-28 shrink-0"
                  />
                ) : (
                  unit && <span className="flex min-h-11 shrink-0 items-center text-sm text-ink/60">{unit}</span>
                )}
              </span>
            </Field>
          </div>
          {hasPrice && (
            <Field
              label={isBuy ? "Total Harga (Rp)" : "Total Nilai Stok (Rp)"}
              hint={
                t !== null && q > 0
                  ? `${formatRupiah(t)} / ${formatQty(q)} ${unit} = ${formatRupiah(
                      Math.round(t / q)
                    )} per ${unit}`
                  : "Total keseluruhan, bukan harga satuan."
              }
            >
              <input
                type="number"
                required={isBuy}
                min="0"
                step="1"
                value={total}
                onChange={(e) => setTotal(e.target.value)}
                className={inputClass}
              />
            </Field>
          )}
          {isBuy && (
            <div className="grid grid-cols-2 gap-3">
              <Field label="Merek" hint="Opsional">
                <input
                  maxLength={120}
                  value={brand}
                  onChange={(e) => setBrand(e.target.value)}
                  placeholder="mis. Segitiga Biru"
                  className={inputClass}
                />
              </Field>
              <Field label="Supplier" hint="Opsional">
                <input
                  maxLength={120}
                  value={supplier}
                  onChange={(e) => setSupplier(e.target.value)}
                  className={inputClass}
                />
              </Field>
            </div>
          )}
          <Field
            label="Catatan"
            hint={
              type === "OPNAME"
                ? "Opsional. Sisa stok akan disamakan dengan hasil hitung fisik."
                : "Opsional"
            }
          >
            <input
              maxLength={120}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className={inputClass}
            />
          </Field>
        </fieldset>
        <Footer pending={pending} error={error} onClose={onClose} />
      </form>
    </Modal>
  );
}
