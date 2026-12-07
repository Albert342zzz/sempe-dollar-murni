"use client";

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
import {
  addMaterial,
  addMovement,
  updateMaterial,
  updateMovement,
} from "@/app/admin/materials/actions";
import { formatRupiah } from "@/lib/flavors";
import {
  MATERIAL_UNITS,
  formatQty,
  type MaterialCategory,
  type MaterialStatus,
  type Movement,
  type MovementType,
} from "@/lib/materials";
import Modal from "@/components/Modal";
import Spinner from "@/components/Spinner";

export type MaterialInfo = {
  id: number;
  name: string;
  category: MaterialCategory;
  unit: string;
  minStock: number;
  archived: boolean;
};

export const inputClass =
  "w-full min-w-0 rounded-lg border border-brown/20 bg-cream-soft px-3 py-2 text-sm text-ink outline-none transition focus:border-terracotta disabled:opacity-60";
const labelClass = "mb-1.5 block text-sm font-medium text-ink";

export const primaryButton =
  "inline-flex cursor-pointer items-center gap-2 rounded-lg bg-terracotta px-4 py-2.5 text-sm text-white transition hover:bg-brown disabled:cursor-not-allowed disabled:opacity-50";
export const secondaryButton =
  "inline-flex cursor-pointer items-center gap-2 rounded-lg border border-brown/20 px-4 py-2.5 text-sm text-ink/80 transition hover:bg-cream-soft disabled:cursor-not-allowed disabled:opacity-50";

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
          className={secondaryButton}
        >
          Batal
        </button>
        <button type="submit" disabled={pending} className={primaryButton}>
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

  function save(fn: () => Promise<{ ok: boolean; error?: string }>) {
    if (pending) return;
    setError(null);
    start(async () => {
      try {
        const res = await fn();
        if (!res.ok) {
          setError(res.error ?? "Gagal menyimpan.");
          return;
        }
        onClose();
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

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const input = { name, category, unit, minStock: num(minStock) ?? 0 };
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
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as MaterialCategory)}
                className={inputClass}
              >
                <option value="BAHAN">Bahan</option>
                <option value="KEMASAN">Kemasan</option>
              </select>
            </Field>
            <Field
              label="Satuan"
              hint={unitLocked ? "Terkunci, sudah ada riwayat" : undefined}
            >
              <select
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                disabled={unitLocked}
                className={inputClass}
              >
                {MATERIAL_UNITS.map((u) => (
                  <option key={u}>{u}</option>
                ))}
              </select>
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

  const form = MOVEMENT_FORM[type];
  const unit = materials.find((m) => m.id === materialId)?.unit ?? "";
  const q = num(qty) ?? 0;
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
    save(() =>
      movement
        ? updateMovement(materialId, movement.id, input)
        : addMovement(materialId, input)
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
              <select
                required
                value={materialId || ""}
                onChange={(e) => setMaterialId(Number(e.target.value))}
                className={inputClass}
              >
                <option value="" disabled>
                  Pilih bahan
                </option>
                {materials.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={isBuy ? "Tanggal Beli" : "Tanggal"}>
              <input
                type="date"
                required
                max={today}
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label={unit ? `${form.qty} (${unit})` : form.qty}>
              <input
                type="number"
                required
                min={type === "OPNAME" ? "0" : "0.001"}
                step="0.001"
                value={qty}
                onChange={(e) => setQty(e.target.value)}
                className={inputClass}
              />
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
