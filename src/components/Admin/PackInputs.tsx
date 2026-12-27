"use client";

// "How many of each package": one number per size. Shared by Catat Produksi and
// "Ubah kemasan". Phones: one row per size; from `sm` up a grid.

import { useState } from "react";
import { inputClass } from "@/components/Admin/MaterialForms";
import { packedKg, type Packed } from "@/lib/packing";
import type { SizeInfo } from "@/lib/hpp";
import { formatQty } from "@/lib/materials";

export type PackValues = Record<number, string>; // size id -> typed text

export const toPacked = (values: PackValues): Packed[] =>
  Object.entries(values).flatMap(([id, v]) => (Number(v) > 0 ? [{ sizeId: Number(id), qty: Number(v) }] : []));

export const fromPacked = (packed: Packed[]): PackValues => Object.fromEntries(packed.map((p) => [p.sizeId, String(p.qty)]));

export function PackInputs({
  legend,
  sizes,
  values,
  onChange,
  stock,
}: {
  legend: string;
  sizes: SizeInfo[];
  values: PackValues;
  onChange: (values: PackValues) => void;
  // Recorded stock per size: shown next to the size, and sizes without any
  // stay folded until asked for.
  stock?: Map<number, number>;
}) {
  const [all, setAll] = useState(false);
  const shown = !stock || all ? sizes : sizes.filter((s) => (stock.get(s.id) ?? 0) > 0 || values[s.id]);
  const kg = packedKg(toPacked(values), sizes).kg;
  return (
    <fieldset className="min-w-0">
      <legend className="mb-1.5 flex w-full items-baseline justify-between gap-3">
        <span className="text-base font-semibold text-ink md:text-sm">{legend}</span>
        {kg > 0 && <span className="text-sm text-ink/60 tabular-nums md:text-xs">kira-kira {formatQty(kg)} kg</span>}
      </legend>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {shown.map((s) => {
          const left = stock ? (stock.get(s.id) ?? 0) : null;
          const over = left !== null && Number(values[s.id] || 0) > Math.max(0, left);
          return (
            <label key={s.id} className="flex min-w-0 items-center justify-between gap-3 rounded-xl border border-brown/10 bg-white/60 py-1.5 pr-1.5 pl-3">
              <span className="min-w-0">
                <span className="block text-base text-ink [overflow-wrap:anywhere] md:text-sm">{s.label}</span>
                {left !== null && (
                  <span className={`block text-sm md:text-xs ${over ? "font-medium text-terracotta" : "text-ink/60"}`}>
                    {over ? "lebih dari stok" : "stok"} {left.toLocaleString("id-ID")}
                  </span>
                )}
              </span>
              <input
                type="text"
                inputMode="numeric"
                value={values[s.id] ?? ""}
                onChange={(e) => onChange({ ...values, [s.id]: e.target.value.replace(/\D/g, "").slice(0, 6) })}
                placeholder="0"
                className={`${inputClass} w-24! shrink-0 text-right tabular-nums`}
              />
            </label>
          );
        })}
      </div>
      {shown.length === 0 && <p className="text-base text-ink/60 md:text-sm">Belum ada stok tercatat untuk rasa ini.</p>}
      {stock && shown.length < sizes.length && (
        <button type="button" onClick={() => setAll(true)} className="mt-1 min-h-11 text-base font-medium text-terracotta md:min-h-8 md:text-sm">
          Ukuran lain
        </button>
      )}
    </fieldset>
  );
}

// A weight in kg; accepts "1,5" and "1.5".
export function KgInput({ label, value, onChange, hint, placeholder = "0" }: { label: string; value: string; onChange: (v: string) => void; hint?: string; placeholder?: string }) {
  return (
    <label className="block min-w-0">
      <span className="mb-1 block text-sm font-medium text-ink/70 md:text-xs">{label}</span>
      <input
        type="text"
        inputMode="decimal"
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/[^\d.,]/g, "").slice(0, 9))}
        placeholder={placeholder}
        className={inputClass}
      />
      {hint && <span className="mt-1 block text-sm text-ink/60 md:text-xs">{hint}</span>}
    </label>
  );
}
