"use client";

import { useState } from "react";
import Link from "next/link";
import { FiCheck, FiChevronDown, FiCopy, FiRotateCcw } from "react-icons/fi";
import { formatRupiah } from "@/lib/flavors";
import { formatPacks, formatQty, packsToBuy } from "@/lib/materials";
import { shoppingList, type PlannedProduct } from "@/lib/hpp";
import type { HppData } from "@/lib/hpp-data";
import { buttonClass } from "@/components/Button";

const keyOf = (flavorId: string, sizeId: number) => `${flavorId}:${sizeId}`;
const rp = (n: number) => formatRupiah(Math.round(n));

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-2xl border border-brown/15 bg-cream p-4 sm:p-5">
      <p className="text-sm text-ink/60">{label}</p>
      <p className="mt-1 text-base font-semibold sm:mt-2 sm:text-2xl text-ink">{value}</p>
      {sub && <p className="mt-1 text-xs text-ink/50">{sub}</p>}
    </div>
  );
}

type Plan = { products: PlannedProduct[]; unknown: string[] };

export default function ShoppingPlanner({
  data,
  forecast,
  recent,
}: {
  data: HppData;
  forecast: Plan;
  recent: Plan;
}) {
  const [basis, setBasis] = useState<"forecast" | "recent">("forecast");
  const { products, unknown } = basis === "forecast" ? forecast : recent;
  const options = [
    { key: "forecast" as const, label: "Prakiraan tren", plan: forecast },
    { key: "recent" as const, label: "Rata-rata 3 bulan terakhir", plan: recent },
  ];

  // Only cells the admin changed; everything else follows the chosen basis.
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [keepMin, setKeepMin] = useState(false);
  const [copied, setCopied] = useState(false);

  const baseQty = new Map(
    products.map((p) => [keyOf(p.flavorId, p.sizeId), p.qty])
  );
  const cell = (flavorId: string, sizeId: number) => {
    const key = keyOf(flavorId, sizeId);
    return edits[key] ?? String(baseQty.get(key) ?? 0);
  };
  const qtyOf = (flavorId: string, sizeId: number) =>
    Math.min(1_000_000, Math.max(0, Math.floor(Number(cell(flavorId, sizeId)) || 0)));

  const plan = data.flavors.flatMap((f) =>
    data.sizes.map((s) => ({
      flavorId: f.id,
      sizeId: s.id,
      qty: qtyOf(f.id, s.id),
    }))
  );
  const totalPcs = plan.reduce((s, p) => s + p.qty, 0);

  const { rows, noRecipe, noPackaging } = shoppingList(
    plan,
    {
      recipes: new Map(data.recipes.map((r) => [r.flavorId, r])),
      packaging: new Map(data.packaging.map((p) => [p.sizeId, p.items])),
      sizes: data.sizes,
      materials: new Map(data.materials.map((m) => [m.id, m])),
    },
    keepMin
  );
  const toBuy = rows.filter((r) => r.toBuy > 0);
  const estimate = toBuy.reduce((s, r) => s + (r.cost ?? 0), 0);
  const unpriced = toBuy.filter((r) => r.cost === null).length;

  const flavorNames = noRecipe.map(
    (id) => data.flavors.find((f) => f.id === id)?.name ?? id
  );
  const sizeNames = noPackaging.map(
    (id) => data.sizes.find((s) => s.id === id)?.label ?? String(id)
  );
  const incomplete = flavorNames.length > 0 || sizeNames.length > 0;

  function qtyInput(
    f: { id: string; name: string },
    s: { id: number; label: string },
    width: string
  ) {
    const key = keyOf(f.id, s.id);
    return (
      <input
        type="number"
        inputMode="numeric"
        min="0"
        step="1"
        aria-label={`${f.name} ${s.label}`}
        value={cell(f.id, s.id)}
        onChange={(e) => setEdits((prev) => ({ ...prev, [key]: e.target.value }))}
        className={`${width} rounded-lg border px-2 py-1.5 text-sm text-ink outline-none transition focus:border-terracotta ${
          key in edits
            ? "border-terracotta/60 bg-terracotta/5"
            : "border-brown/20 bg-cream-soft"
        }`}
      />
    );
  }

  async function copyList() {
    const text = [
      "Daftar Belanja",
      ...toBuy.map(
        (r) =>
          r.material.pack
            ? `- ${r.material.name}: ${packsToBuy(r.toBuy, r.material.pack)} ${r.material.pack.name} (kurang ${formatQty(r.toBuy)} ${r.material.unit})`
            : `- ${r.material.name}: ${formatQty(r.toBuy)} ${r.material.unit}`
      ),
    ].join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.alert("Gagal menyalin.");
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-ink/60">Dasar jumlah produksi:</span>
        {options.map((o) => (
          <button
            key={o.key}
            onClick={() => {
              setBasis(o.key);
              setEdits({});
            }}
            aria-pressed={basis === o.key}
            className={`cursor-pointer rounded-full border px-4 py-1.5 text-sm transition ${
              basis === o.key
                ? "border-terracotta bg-terracotta text-white"
                : "border-brown/20 text-ink/70 hover:bg-cream"
            }`}
          >
            {o.label} (
            {formatQty(o.plan.products.reduce((s, p) => s + p.qty, 0))} pcs)
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 [&>*:last-child:nth-child(odd)]:col-span-2 sm:[&>*:last-child:nth-child(odd)]:col-span-1">
        <Stat label="Rencana Produksi" value={`${formatQty(totalPcs)} pcs`} />
        <Stat
          label="Perlu Dibeli"
          value={`${toBuy.length} bahan`}
          sub={incomplete ? "Belum semua produk terhitung" : undefined}
        />
        <Stat
          label="Perkiraan Belanja"
          value={rp(estimate)}
          sub={unpriced > 0 ? `${unpriced} bahan belum punya harga` : undefined}
        />
      </div>

      {(incomplete || unknown.length > 0) && (
        <div className="space-y-1 rounded-xl border border-gold/30 bg-gold/10 px-4 py-3 text-sm text-ink/70">
          {flavorNames.length > 0 && (
            <p>
              <b>Belum terhitung, resep kosong:</b> {flavorNames.join(", ")}
            </p>
          )}
          {sizeNames.length > 0 && (
            <p>
              <b>Belum terhitung, kemasan kosong:</b> {sizeNames.join(", ")}
            </p>
          )}
          {unknown.length > 0 && (
            <p>
              <b>Tidak dikenali di laporan penjualan:</b> {unknown.join(", ")}
            </p>
          )}
          {incomplete && (
            <Link
              href="/admin/recipes"
              className="inline-block font-medium text-terracotta underline"
            >
              Lengkapi di Resep &amp; HPP
            </Link>
          )}
        </div>
      )}

      <section className="rounded-2xl border border-brown/15 bg-cream">
        <div className="flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
          <h2 className="text-lg font-semibold text-ink">Yang Perlu Dibeli</h2>
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex cursor-pointer items-center gap-2 text-sm text-ink/70">
              <input
                type="checkbox"
                checked={keepMin}
                onChange={(e) => setKeepMin(e.target.checked)}
                className="accent-terracotta"
              />
              Sisakan stok minimum
            </label>
            <button
              onClick={copyList}
              disabled={toBuy.length === 0}
              className={buttonClass()}
            >
              {copied ? <FiCheck /> : <FiCopy />}
              {copied ? "Tersalin" : "Salin Daftar"}
            </button>
          </div>
        </div>
        {rows.length === 0 ? (
          <p className="border-t border-brown/10 p-10 text-center text-sm text-ink/50">
            Belum ada kebutuhan bahan. Isi resep dan kemasan, atau isi jumlah
            produksi di bawah.
          </p>
        ) : (
          <>
          <ul className="divide-y divide-brown/10 border-t border-brown/10 md:hidden">
            {rows.map(({ material: m, need, toBuy: buy, cost }) => (
              <li key={m.id} className="flex items-start justify-between gap-3 px-4 py-3 text-sm">
                <div className="min-w-0">
                  <Link
                    href={`/admin/materials/${m.id}`}
                    className="font-medium text-ink hover:text-terracotta"
                  >
                    {m.name}
                  </Link>
                  <p className="text-xs text-ink/50">
                    Butuh {formatQty(need)} · stok {formatQty(m.stock)} {m.unit}
                    {m.pack && buy > 0 && ` · kurang ${formatQty(buy)} ${m.unit}`}
                  </p>
                </div>
                <div className="shrink-0 text-right tabular-nums">
                  {buy > 0 ? (
                    <p className="font-semibold text-terracotta">
                      Beli {m.pack ? `${packsToBuy(buy, m.pack)} ${m.pack.name}` : `${formatQty(buy)} ${m.unit}`}
                    </p>
                  ) : (
                    <p className="font-semibold text-olive">Cukup</p>
                  )}
                  {buy > 0 && (
                    <p className="text-xs text-ink/50">
                      {cost === null ? "Belum ada harga" : rp(cost)}
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-left text-sm">
              <thead className="border-y border-brown/10 text-xs uppercase tracking-wide text-ink/50">
                <tr>
                  <th className="px-5 py-3 font-medium">Bahan</th>
                  <th className="px-4 py-3 text-right font-medium">Kebutuhan</th>
                  <th className="px-4 py-3 text-right font-medium">Sisa Stok</th>
                  <th className="px-4 py-3 text-right font-medium">Beli</th>
                  <th className="px-5 py-3 text-right font-medium">Perkiraan</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ material: m, need, toBuy: buy, cost }) => (
                  <tr
                    key={m.id}
                    className="border-b border-brown/5 last:border-0 hover:bg-cream-soft"
                  >
                    <td className="px-5 py-3">
                      <Link
                        href={`/admin/materials/${m.id}`}
                        className="font-medium text-ink hover:text-terracotta hover:underline"
                      >
                        {m.name}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-ink/70">
                      {formatQty(need)} {m.unit}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-ink/70">
                      {formatQty(m.stock)} {m.unit}
                      {formatPacks(m.stock, m.unit, m.pack ?? null) && (
                        <span className="block text-xs">{formatPacks(m.stock, m.unit, m.pack ?? null)}</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums">
                      {buy > 0 ? (
                        <span className="text-terracotta">
                          {m.pack ? `${packsToBuy(buy, m.pack)} ${m.pack.name}` : `${formatQty(buy)} ${m.unit}`}
                          {m.pack && (
                            <span className="block text-xs font-normal text-ink/60">
                              kurang {formatQty(buy)} {m.unit}
                            </span>
                          )}
                        </span>
                      ) : (
                        <span className="text-olive">Cukup</span>
                      )}
                    </td>
                    <td className="px-5 py-3 text-right tabular-nums text-ink/70">
                      {cost === null ? "Belum ada harga" : buy > 0 ? rp(cost) : "-"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}
      </section>

      <section className="rounded-2xl border border-brown/15 bg-cream">
        <div className="flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
          <div>
            <h2 className="text-lg font-semibold text-ink">
              Jumlah Produksi (pcs)
            </h2>
            <p className="text-sm text-ink/50">
              Diisi dari dasar yang dipilih di atas. Ubah kalau perlu, misalnya kurangi
              produk yang stok jadinya masih ada. Perubahan tidak disimpan.
            </p>
          </div>
          <button
            onClick={() => setEdits({})}
            disabled={Object.keys(edits).length === 0}
            className={buttonClass({ variant: "secondary" })}
          >
            <FiRotateCcw /> Batalkan perubahan
          </button>
        </div>
        <div className="divide-y divide-brown/10 border-t border-brown/10 md:hidden">
          {data.flavors.map((f) => {
            const total = data.sizes.reduce((sum, s) => sum + qtyOf(f.id, s.id), 0);
            return (
              <details key={f.id} className="group px-4 py-3">
                <summary className="flex cursor-pointer list-none items-center justify-between text-sm">
                  <span className="font-medium text-ink">{f.name}</span>
                  <span className="flex items-center gap-2 text-ink/60">
                    {formatQty(total)} pcs
                    <FiChevronDown className="transition-transform group-open:rotate-180" />
                  </span>
                </summary>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  {data.sizes.map((s) => (
                    <label key={s.id} className="block min-w-0">
                      <span className="mb-1 block text-xs text-ink/50">{s.label}</span>
                      {qtyInput(f, s, "w-full")}
                    </label>
                  ))}
                </div>
              </details>
            );
          })}
        </div>
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full min-w-[900px] text-left text-sm">
            <thead className="border-y border-brown/10 text-xs uppercase tracking-wide text-ink/50">
              <tr>
                <th className="px-5 py-3 font-medium">Rasa</th>
                {data.sizes.map((s) => (
                  <th key={s.id} className="px-2 py-3 font-medium">
                    {s.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.flavors.map((f) => (
                <tr key={f.id} className="border-b border-brown/5 last:border-0">
                  <td className="px-5 py-2 font-medium text-ink">{f.name}</td>
                  {data.sizes.map((s) => {
                    return (
                      <td key={s.id} className="px-2 py-2">
                        {qtyInput(f, s, "w-20")}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
