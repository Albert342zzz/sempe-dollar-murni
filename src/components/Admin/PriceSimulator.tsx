"use client";

import { useState } from "react";
import { formatRupiah } from "@/lib/flavors";
import { formatQty } from "@/lib/materials";
import { byLast, priceImpact, type HppData } from "@/lib/hpp";
import Select from "@/components/Select";
import { inputClass } from "./MaterialForms";
import { ChangeBadge, ImpactList } from "./PriceImpact";

const rp = (n: number) => formatRupiah(Math.round(n));
const STEPS = [-0.1, 0.1, 0.2, 0.5];

// "What if this material costs X?": the HPP and profit of every product that
// uses it, at a price typed by the admin. Nothing is saved.
export default function PriceSimulator({ data, priceLabel }: { data: HppData; priceLabel: string }) {
  const used = new Set([
    ...data.recipes.flatMap((r) => r.items.map((i) => i.materialId)),
    ...data.packaging.flatMap((p) => p.items.map((i) => i.materialId)),
  ]);
  const options = data.materials.filter(
    (m) => !m.archived && used.has(m.id) && byLast(m) !== null
  );
  const [materialId, setMaterialId] = useState("");
  const [unitPrice, setUnitPrice] = useState("");

  const m = options.find((o) => String(o.id) === materialId);
  const current = m ? byLast(m) : null;
  const next = Number(unitPrice);
  const valid = current !== null && unitPrice.trim() !== "" && Number.isFinite(next) && next >= 0;
  const changed = valid && Math.abs(next - current) >= 0.005;

  function pick(id: string) {
    setMaterialId(id);
    const chosen = options.find((o) => String(o.id) === id);
    const p = chosen ? byLast(chosen) : null;
    setUnitPrice(p === null ? "" : String(Math.round(p * 100) / 100));
  }
  const setFromPack = (v: string) =>
    setUnitPrice(v.trim() === "" || !m?.pack ? "" : String(Number(v) / m.pack.size));
  const packValue =
    m?.pack && unitPrice.trim() !== "" ? String(Math.round(next * m.pack.size)) : "";

  if (options.length === 0) return null;

  return (
    <section className="rounded-2xl border border-brown/15 bg-cream p-4 sm:p-5">
      <h2 className="font-semibold text-ink">Simulasi harga bahan</h2>
      <p className="mt-0.5 text-xs text-ink/60">
        Coba kalau harga satu bahan naik atau turun: HPP dan untung setiap produk
        (dari harga {priceLabel}) langsung terlihat. Hanya hitungan, tidak ada yang disimpan.
      </p>

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <Select
          label="Bahan"
          placeholder="Pilih bahan"
          value={materialId}
          onChange={pick}
          options={options.map((o) => ({
            value: String(o.id),
            label: o.name,
            hint: `${rp(byLast(o)!)}/${o.unit}`,
          }))}
        />
        {m && current !== null && (
          <p className="self-center text-sm text-ink/60">
            Sekarang <b className="text-ink tabular-nums">{rp(current)}/{m.unit}</b>
            {m.pack && (
              <span className="tabular-nums">
                {" "}
                · {rp(current * m.pack.size)}/{m.pack.name} ({formatQty(m.pack.size)} {m.unit})
              </span>
            )}
          </p>
        )}
      </div>

      {m && current !== null && (
        <>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-ink">
                Harga baru per {m.unit} (Rp)
              </span>
              <input
                type="number"
                inputMode="decimal"
                min="0"
                step="any"
                value={unitPrice}
                onChange={(e) => setUnitPrice(e.target.value)}
                className={inputClass}
              />
            </label>
            {m.pack && (
              <label className="block">
                <span className="mb-1 block text-sm font-medium text-ink">
                  atau per {m.pack.name} {formatQty(m.pack.size)} {m.unit} (Rp)
                </span>
                <input
                  type="number"
                  inputMode="numeric"
                  min="0"
                  step="any"
                  value={packValue}
                  onChange={(e) => setFromPack(e.target.value)}
                  className={inputClass}
                />
              </label>
            )}
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            {STEPS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setUnitPrice(String(Math.round(current * (1 + s) * 100) / 100))}
                className="cursor-pointer rounded-full border border-brown/20 px-3 py-1 text-xs text-ink/70 transition hover:bg-cream-soft"
              >
                {s > 0 ? "+" : "−"}
                {Math.round(Math.abs(s) * 100)}%
              </button>
            ))}
          </div>

          {changed && (
            <div className="mt-4 rounded-xl bg-cream-soft/60 px-3 py-2">
              <p className="flex flex-wrap items-center gap-2 text-sm">
                <span className="font-medium text-ink">{m.name}</span>
                {current > 0 && <ChangeBadge change={next / current - 1} />}
                <span className="tabular-nums text-ink/60">
                  {rp(current)} → <b className="text-ink">{rp(next)}</b>/{m.unit}
                </span>
              </p>
              <ImpactList products={priceImpact(m.id, current, data, next)} />
            </div>
          )}
        </>
      )}
    </section>
  );
}
