"use client";

import { useState } from "react";
import { FiBookOpen, FiPackage, FiPlus, FiTrash2 } from "react-icons/fi";
import { saveRecipe, savePackaging } from "@/app/admin/recipes/actions";
import { formatRupiah } from "@/lib/flavors";
import {
  compatibleUnits,
  doughCostPerKg,
  ingredientsCost,
  sizeKg,
  type Ingredient,
  type MaterialCost,
  type RecipeData,
  type SizeInfo,
} from "@/lib/hpp";
import Modal from "@/components/Modal";
import Select from "@/components/Select";
import { Field, Footer, inputClass, useSave } from "./MaterialForms";

type Row = { key: number; materialId: number; qty: string; unit: string };

let nextKey = 1;
const blankRow = (): Row => ({ key: nextKey++, materialId: 0, qty: "", unit: "" });
const toRows = (items: Ingredient[]): Row[] =>
  items.map((i) => ({
    key: nextKey++,
    materialId: i.materialId,
    qty: String(i.qty),
    unit: i.unit,
  }));

// Untouched rows are ignored; half-filled ones are sent so the server can
// point out what's missing.
const toItems = (rows: Row[]): Ingredient[] =>
  rows
    .filter((r) => r.materialId || r.qty.trim())
    .map((r) => ({ materialId: r.materialId, qty: Number(r.qty), unit: r.unit }));

function IngredientRows({
  rows,
  onChange,
  materials,
}: {
  rows: Row[];
  onChange: (rows: Row[]) => void;
  materials: MaterialCost[];
}) {
  const update = (key: number, patch: Partial<Row>) =>
    onChange(rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  return (
    <div className="space-y-2">
      {rows.map((r) => {
        const selected = materials.find((m) => m.id === r.materialId);
        // Hide archived materials and ones already used in another row.
        const options = materials.filter(
          (m) =>
            m.id === r.materialId ||
            (!m.archived && !rows.some((o) => o.materialId === m.id))
        );
        return (
          <div
            key={r.key}
            className="flex flex-wrap items-center gap-2 border-b border-brown/10 pb-2 sm:flex-nowrap sm:border-0 sm:pb-0"
          >
            <Select
              label="Bahan"
              placeholder="Pilih bahan"
              value={r.materialId ? String(r.materialId) : ""}
              onChange={(v) => {
                const m = materials.find((x) => x.id === Number(v));
                if (m) update(r.key, { materialId: m.id, unit: m.unit });
              }}
              options={options.map((m) => ({ value: String(m.id), label: m.name }))}
              className="basis-full sm:basis-0 sm:flex-1"
            />
            <input
              aria-label="Jumlah"
              type="number"
              min="0.001"
              step="0.001"
              inputMode="decimal"
              value={r.qty}
              onChange={(e) => update(r.key, { qty: e.target.value })}
              className={`${inputClass} flex-1 sm:!w-20 sm:flex-none`}
            />
            <Select
              label="Satuan"
              placeholder="—"
              value={r.unit}
              disabled={!selected}
              onChange={(v) => update(r.key, { unit: v })}
              options={(selected ? compatibleUnits(selected.unit) : []).map((u) => ({ value: u, label: u }))}
              className="w-24 shrink-0"
            />
            <button
              type="button"
              aria-label="Hapus baris"
              onClick={() => onChange(rows.filter((x) => x.key !== r.key))}
              className="shrink-0 cursor-pointer rounded-lg p-2 tap text-ink/50 transition hover:bg-red-50 hover:text-red-500"
            >
              <FiTrash2 />
            </button>
          </div>
        );
      })}
      <button
        type="button"
        onClick={() => onChange([...rows, blankRow()])}
        className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm text-terracotta transition hover:bg-terracotta/10"
      >
        <FiPlus /> Tambah baris
      </button>
    </div>
  );
}

function CostPreview({
  label,
  cost,
  missing,
}: {
  label: string;
  cost: number;
  missing: string[];
}) {
  return (
    <div className="rounded-lg bg-cream-soft px-3 py-2 text-sm text-ink/70">
      {missing.length > 0 ? (
        <span className="text-terracotta">Belum lengkap: {missing.join(", ")}</span>
      ) : (
        <>
          {label}:{" "}
          <b className="text-ink">{formatRupiah(Math.round(cost))}</b>
        </>
      )}
    </div>
  );
}

const validItems = (items: Ingredient[]) =>
  items.filter((i) => i.materialId && i.qty > 0);

export function RecipeModal({
  flavor,
  recipe,
  others,
  materials,
  onClose,
}: {
  flavor: { id: string; name: string };
  recipe?: RecipeData;
  others: { name: string; recipe: RecipeData }[];
  materials: MaterialCost[];
  onClose: () => void;
}) {
  const { pending, error, save } = useSave(onClose);
  const [yieldKg, setYieldKg] = useState(recipe ? String(recipe.yieldKg) : "");
  const [otherCost, setOtherCost] = useState(
    recipe ? String(recipe.otherCost) : ""
  );
  const [rows, setRows] = useState<Row[]>(() =>
    recipe ? toRows(recipe.items) : [blankRow()]
  );

  const items = toItems(rows);
  const preview = { items: validItems(items), yieldKg: Number(yieldKg) };
  const cost =
    preview.yieldKg > 0 && preview.items.length > 0
      ? doughCostPerKg(
          { flavorId: flavor.id, otherCost: Number(otherCost) || 0, ...preview },
          new Map(materials.map((m) => [m.id, m]))
        )
      : null;

  function copyFrom(flavorId: string) {
    const source = others.find((o) => o.recipe.flavorId === flavorId)?.recipe;
    if (!source) return;
    setYieldKg(String(source.yieldKg));
    setOtherCost(String(source.otherCost));
    setRows(toRows(source.items));
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    save(() =>
      saveRecipe(flavor.id, {
        yieldKg: Number(yieldKg),
        otherCost: Number(otherCost) || 0,
        items,
      })
    );
  }

  return (
    <Modal
      title={`Resep ${flavor.name}`}
      icon={<FiBookOpen />}
      onClose={onClose}
      dismissable={!pending}
    >
      <form onSubmit={submit}>
        <fieldset disabled={pending} className="space-y-4">
          {others.length > 0 && (
            <Field
              label="Salin dari rasa lain"
              hint="Isi form di bawah diganti dengan resep rasa itu, lalu bisa diubah."
            >
              <Select
                label="Salin dari rasa lain"
                placeholder="Pilih rasa"
                value=""
                onChange={copyFrom}
                options={others.map((o) => ({ value: o.recipe.flavorId, label: o.name }))}
              />
            </Field>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Perkiraan hasil 1 adonan (kg)" hint="Hanya untuk hitung HPP. Hasil sebenarnya diisi di Catat Produksi">
              <input
                type="number"
                required
                min="0.001"
                step="0.001"
                value={yieldKg}
                onChange={(e) => setYieldKg(e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label="Biaya lain (Rp)" hint="Tenaga kerja, gas, dll. per adonan">
              <input
                type="number"
                min="0"
                step="1"
                value={otherCost}
                onChange={(e) => setOtherCost(e.target.value)}
                placeholder="0"
                className={inputClass}
              />
            </Field>
          </div>

          <div>
            <p className="mb-1.5 text-sm font-medium text-ink">
              Bahan untuk 1 adonan
            </p>
            <IngredientRows rows={rows} onChange={setRows} materials={materials} />
          </div>

          {cost && <CostPreview label="Biaya per kg sempe" {...cost} />}
        </fieldset>
        <Footer pending={pending} error={error} onClose={onClose} />
      </form>
    </Modal>
  );
}

export function PackagingModal({
  size,
  items: initial,
  materials,
  onClose,
}: {
  size: SizeInfo;
  items: Ingredient[];
  materials: MaterialCost[];
  onClose: () => void;
}) {
  const { pending, error, save } = useSave(onClose);
  const [rows, setRows] = useState<Row[]>(() =>
    initial.length > 0 ? toRows(initial) : [blankRow()]
  );
  const [grams, setGrams] = useState(size.netGrams ? String(size.netGrams) : "");
  const items = toItems(rows);
  const previewItems = validItems(items);
  const labelKg = sizeKg(size.label);
  const labelGrams = labelKg === null ? null : Math.round(labelKg * 1000);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    // Empty, or the same as the label, means "as labelled".
    const n = grams.trim() === "" ? null : Number(grams);
    save(() => savePackaging(size.id, items, n === labelGrams ? null : n));
  }

  // Packaging materials first; the rest stay selectable.
  const sorted = [...materials].sort(
    (a, b) => Number(b.category === "KEMASAN") - Number(a.category === "KEMASAN")
  );

  return (
    <Modal
      title={`Kemasan ${size.label}`}
      icon={<FiPackage />}
      onClose={onClose}
      dismissable={!pending}
    >
      <form onSubmit={submit}>
        <fieldset disabled={pending} className="space-y-4">
          <Field
            label="Berat isi per bungkus (gram)"
            hint={
              labelGrams === null
                ? "Wajib diisi: berat tidak terbaca dari nama ukuran."
                : `Kosongkan kalau isinya memang ${labelGrams.toLocaleString("id-ID")} g sesuai label. Isi kalau beda, misalnya label 800gr tapi isinya 700 g.`
            }
          >
            <input
              type="number"
              inputMode="numeric"
              min="1"
              max="100000"
              step="1"
              required={labelGrams === null}
              value={grams}
              onChange={(e) => setGrams(e.target.value)}
              placeholder={labelGrams === null ? "" : String(labelGrams)}
              className={inputClass}
            />
          </Field>
          <div>
            <p className="mb-1.5 text-sm font-medium text-ink">
              Kemasan untuk 1 bungkus
            </p>
            <IngredientRows rows={rows} onChange={setRows} materials={sorted} />
          </div>
          {previewItems.length > 0 && (
            <CostPreview
              label="Biaya kemasan per bungkus"
              {...ingredientsCost(
                previewItems,
                new Map(materials.map((m) => [m.id, m]))
              )}
            />
          )}
        </fieldset>
        <Footer pending={pending} error={error} onClose={onClose} />
      </form>
    </Modal>
  );
}
