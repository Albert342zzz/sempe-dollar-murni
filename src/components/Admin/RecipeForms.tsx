"use client";

import { useState } from "react";
import { FiBookOpen, FiPackage, FiPlus, FiTrash2 } from "react-icons/fi";
import { saveRecipe, savePackaging } from "@/app/admin/recipes/actions";
import { formatRupiah } from "@/lib/flavors";
import {
  compatibleUnits,
  doughCostPerKg,
  ingredientsCost,
  type Ingredient,
  type MaterialCost,
  type RecipeData,
} from "@/lib/hpp";
import Modal from "@/components/Modal";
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
            <select
              aria-label="Bahan"
              value={r.materialId || ""}
              onChange={(e) => {
                const m = materials.find((x) => x.id === Number(e.target.value));
                if (m) update(r.key, { materialId: m.id, unit: m.unit });
              }}
              className={`${inputClass} basis-full sm:basis-0 sm:flex-1`}
            >
              <option value="" disabled>
                Pilih bahan
              </option>
              {options.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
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
            <select
              aria-label="Satuan"
              value={r.unit}
              disabled={!selected}
              onChange={(e) => update(r.key, { unit: e.target.value })}
              className={`${inputClass} !w-24 shrink-0 sm:!w-20`}
            >
              {(selected ? compatibleUnits(selected.unit) : [""]).map((u) => (
                <option key={u}>{u}</option>
              ))}
            </select>
            <button
              type="button"
              aria-label="Hapus baris"
              onClick={() => onChange(rows.filter((x) => x.key !== r.key))}
              className="shrink-0 cursor-pointer rounded-lg p-2 text-ink/50 transition hover:bg-red-50 hover:text-red-500"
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
              <select
                value=""
                onChange={(e) => copyFrom(e.target.value)}
                className={inputClass}
              >
                <option value="">Pilih rasa</option>
                {others.map((o) => (
                  <option key={o.recipe.flavorId} value={o.recipe.flavorId}>
                    {o.name}
                  </option>
                ))}
              </select>
            </Field>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Hasil 1 adonan (kg)" hint="Berat sempe jadi">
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
  size: { id: number; label: string };
  items: Ingredient[];
  materials: MaterialCost[];
  onClose: () => void;
}) {
  const { pending, error, save } = useSave(onClose);
  const [rows, setRows] = useState<Row[]>(() =>
    initial.length > 0 ? toRows(initial) : [blankRow()]
  );
  const items = toItems(rows);
  const previewItems = validItems(items);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    save(() => savePackaging(size.id, items));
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
