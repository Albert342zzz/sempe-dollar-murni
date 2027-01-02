"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { FiCheckCircle, FiChevronDown, FiChevronRight, FiEdit2, FiPlus, FiSliders, FiTrash2 } from "react-icons/fi";
import { deleteRecipe } from "@/app/admin/recipes/actions";
import { formatRupiah } from "@/lib/flavors";
import { formatDay, formatQty } from "@/lib/materials";
import {
  byAvg,
  byLast,
  doughCostPerKg,
  hppHistory,
  ingredientsCost,
  markupOf,
  netKg,
  priceChanges,
  priceImpact,
  productCost,
  sharedPerBatch,
  sizeKg,
  tierPrices,
  type HppData,
  type Ingredient,
  type SizeInfo,
} from "@/lib/hpp";
import Select from "@/components/Select";
import Button, { textLink } from "@/components/Button";
import Skeleton from "@/components/Skeleton";
import Spinner from "@/components/Spinner";
import AdminPage from "./ui/AdminPage";
import { PILL_ROW, pillClass } from "./ui/pills";
import { buttonClass } from "@/components/Button";
import { ChangeBadge, ImpactList, markupTone } from "./PriceImpact";
import YearlyCostCard from "./YearlyCostCard";
import PriceSimulator from "./PriceSimulator";
import type { CostHistory } from "@/lib/archive/costs";
import { batchProfits, type ProductionRun } from "@/lib/batch-profit";
import BatchProfitTab from "./BatchProfitTab";
import { GENERAL_TIER_LABEL } from "@/lib/price-tiers";
import { PackagingModal, RecipeModal } from "./RecipeForms";
import SharedCosts, { type CostHint, type GasSetup } from "./SharedCosts";

// The chart library is big; only the history tab needs it.
const HppTrendChart = dynamic(() => import("./charts/HppCharts").then((m) => m.HppTrendChart), {
  loading: () => <Skeleton className="h-64 rounded-xl" />,
});

const TABS = [
  { key: "hpp", label: "HPP & Untung" },
  { key: "batch", label: "Laba per Resep" },
  { key: "recipes", label: "Resep per Rasa" },
  { key: "packaging", label: "Kemasan per Ukuran" },
  { key: "costs", label: "Gas, Upah, dll." },
  { key: "history", label: "Riwayat HPP" },
] as const;

type Basis = "last" | "avg";
const BASIS: { key: Basis; label: string; hint: string }[] = [
  {
    key: "last",
    label: "Harga beli terbaru",
    hint: "Perkiraan HPP & untung kalau belanja bahan hari ini. Pakai ini untuk menentukan harga jual.",
  },
  {
    key: "avg",
    label: "Harga rata-rata stok",
    hint: "Biaya sebenarnya dari stok yang ada di gudang (rata-rata tertimbang). Pakai ini untuk pembukuan.",
  },
];

const shortDay = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
const monthShort = (ym: string) =>
  new Date(`${ym}-01T00:00:00Z`).toLocaleDateString("id-ID", {
    month: "short",
    year: "2-digit",
    timeZone: "UTC",
  });

export type Tab = (typeof TABS)[number]["key"];
export const isTab = (t: unknown): t is Tab => TABS.some((x) => x.key === t);
type ModalState =
  | { kind: "recipe"; flavorId: string }
  | { kind: "packaging"; sizeId: number }
  | null;

const rp = (n: number) => formatRupiah(Math.round(n));

const fmtGrams = (g: number) => `${g.toLocaleString("id-ID")} g`;

// "isi 700 g" under a size whose real net weight differs from its label.
function netNote(s: SizeInfo): string | null {
  const label = sizeKg(s.label);
  if (!s.netGrams || (label !== null && Math.round(label * 1000) === s.netGrams)) return null;
  return `isi ${fmtGrams(s.netGrams)}`;
}

export default function RecipeManager({
  data,
  runs,
  yearly,
  alertSince,
  profitDays,
  profitSince,
  costHints,
  gas,
  startTab,
}: {
  data: HppData;
  runs: ProductionRun[];
  yearly: CostHistory;
  alertSince: string; // price changes on or after this date are flagged
  profitDays: number; // "Laba per Resep" looks at the runs of the last days
  profitSince: string;
  costHints: { days: number; batches: number; spent: CostHint[] }; // what the cash book says about electricity, …
  gas: GasSetup;
  startTab?: string; // ?tab=costs
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [deleting, setDeleting] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>(isTab(startTab) ? startTab : "hpp");
  const [modal, setModal] = useState<ModalState>(null);
  const [basis, setBasis] = useState<Basis>("last");
  const price = basis === "last" ? byLast : byAvg;
  // Which selling prices the profit is measured against.
  const [sellTier, setSellTier] = useState<number | null>(null);
  const tiers = data.tiers ?? [];
  const tierName = tiers.find((t) => t.id === sellTier)?.name ?? GENERAL_TIER_LABEL;
  const priced: HppData = sellTier === null ? data : { ...data, prices: tierPrices(data, sellTier) };
  const sells = tab === "hpp" || tab === "batch"; // tabs that use selling prices
  const changes = priceChanges(data.materials, alertSince);
  const history = hppHistory(runs);
  const [historyFlavor, setHistoryFlavor] = useState(() => {
    const counts = new Map<string, number>();
    for (const p of history.points) counts.set(p.flavor, (counts.get(p.flavor) ?? 0) + 1);
    return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
  });

  const materials = new Map(data.materials.map((m) => [m.id, m]));
  const recipes = new Map(data.recipes.map((r) => [r.flavorId, r]));
  const packaging = new Map(data.packaging.map((p) => [p.sizeId, p.items]));
  const prices = new Map(
    priced.prices.map((p) => [`${p.flavorId}:${p.sizeId}`, p.price])
  );

  const filledRecipes = data.flavors.filter((f) => recipes.has(f.id)).length;
  const filledSizes = data.packaging.filter((p) => p.items.length > 0).length;

  const cellOf = (flavorId: string, size: SizeInfo) => {
    const sizeId = size.id;
    const args = [recipes.get(flavorId), packaging.get(sizeId) ?? [], netKg(size), materials] as const;
    const cost = productCost(...args, price);
    // The other basis, to show how far stock cost and today's prices drift.
    const other = productCost(...args, basis === "last" ? byAvg : byLast);
    const sell = prices.get(`${flavorId}:${sizeId}`) ?? 0;
    // Only worth showing when the two bases differ by 1% or more.
    const drift =
      cost.ok && other.ok && Math.abs(cost.hpp - other.hpp) >= 0.01 * other.hpp
        ? cost.hpp - other.hpp
        : 0;
    return { cost, price: sell, markup: cost.ok ? markupOf(sell, cost.hpp) : null, drift };
  };
  const driftText = (drift: number) =>
    `${drift > 0 ? "+" : "−"}${rp(Math.abs(drift))} vs ${
      basis === "last" ? "rata-rata" : "harga terbaru"
    }`;
  // "Untung Rp 4.500 · 27%": profit per piece and as a share of HPP.
  const profitText = (price: number, hpp: number, markup: number | null) =>
    markup === null
      ? "Harga jual belum diisi"
      : `Untung ${rp(price - hpp)} · ${Math.round(markup * 100)}%`;

  const describe = (items: Ingredient[]) =>
    items
      .map(
        (i) =>
          `${materials.get(i.materialId)?.name ?? "?"} ${formatQty(i.qty)} ${i.unit}`
      )
      .join(", ");

  function removeRecipe(flavorId: string, name: string) {
    if (!window.confirm(`Hapus resep ${name}?`)) return;
    setDeleting(flavorId);
    start(async () => {
      try {
        const res = await deleteRecipe(flavorId);
        if (!res.ok) window.alert(res.error ?? "Gagal.");
        else router.refresh();
      } catch {
        window.alert("Koneksi bermasalah. Coba lagi.");
      }
    });
  }

  const editing =
    modal?.kind === "recipe"
      ? data.flavors.find((f) => f.id === modal.flavorId)
      : undefined;
  const editingSize =
    modal?.kind === "packaging"
      ? data.sizes.find((s) => s.id === modal.sizeId)
      : undefined;

  // Every product with a complete HPP and a selling price.
  const markups = data.flavors.flatMap((f) => data.sizes.map((s) => cellOf(f.id, s).markup)).filter((m): m is number => m !== null);
  const averageMarkup = markups.length ? markups.reduce((a, b) => a + b, 0) / markups.length : null;

  return (
    <AdminPage
      title={<>Resep &amp; HPP</>}
      description="Isi resep tiap rasa dan kemasan tiap ukuran. HPP dan untung dihitung otomatis dari harga pembelian bahan."
      hero={
        <OverviewCard
          markup={averageMarkup}
          priced={markups.length}
          recipes={[filledRecipes, data.flavors.length]}
          packaging={[filledSizes, data.sizes.length]}
          onOpen={setTab}
        />
      }
    >
    <div className="space-y-4">
      {data.materials.length === 0 && (
        <p className="rounded-xl border border-gold/30 bg-gold/10 px-4 py-3 text-sm text-ink/70">
          Belum ada bahan.{" "}
          <Link href="/admin/materials" className={textLink}>
            Tambah Bahan Baku
          </Link>{" "}
          dulu, lalu isi resepnya di sini.
        </p>
      )}

      <div className={`${PILL_ROW} md:items-center`}>
        {TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            aria-pressed={tab === t.key}
            className={pillClass(tab === t.key)}
          >
            {t.label}
          </button>
        ))}
        <span className="hidden text-xs text-ink/50 md:inline">
          Resep {filledRecipes}/{data.flavors.length} · Kemasan {filledSizes}/
          {data.sizes.length}
        </span>
      </div>

      {tab !== "history" && tab !== "costs" && (
        <details className="group admin-card md:hidden">
          <summary className="flex min-h-14 list-none items-center gap-3 px-4 py-3">
            <FiSliders className="shrink-0 text-xl text-terracotta" aria-hidden />
            <span className="min-w-0 flex-1">
              <span className="block text-base font-semibold text-ink">Cara hitung</span>
              <span className="block text-sm text-ink/60">
                {BASIS.find((b) => b.key === basis)?.label}
                {sells && tiers.length > 0 && ` · harga ${tierName}`}
              </span>
            </span>
            <FiChevronDown className="shrink-0 text-xl text-ink/40 transition group-open:rotate-180" aria-hidden />
          </summary>
          <div className="space-y-4 border-t border-brown/10 p-4">
            <ChoiceList
              label="Harga bahan yang dipakai"
              options={BASIS.map((b) => ({ key: b.key, label: b.label, hint: b.hint }))}
              value={basis}
              onChange={setBasis}
            />
            {sells && tiers.length > 0 && (
              <ChoiceList
                label="Untung dari harga jual"
                options={[{ id: null, name: GENERAL_TIER_LABEL }, ...tiers].map((t) => ({ key: t.id, label: t.name }))}
                value={sellTier}
                onChange={setSellTier}
              />
            )}
          </div>
        </details>
      )}
      {tab !== "history" && tab !== "costs" && (
        <div className="hidden admin-card p-4 md:block">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-ink/70">Hitung HPP pakai</span>
            <div className="inline-flex rounded-full border border-brown/20 p-0.5" role="group">
              {BASIS.map((b) => (
                <button
                  key={b.key}
                  onClick={() => setBasis(b.key)}
                  aria-pressed={basis === b.key}
                  className={`cursor-pointer rounded-full px-3 py-1 text-xs transition ${
                    basis === b.key ? "bg-ink text-cream" : "text-ink/70 hover:bg-cream-soft"
                  }`}
                >
                  {b.label}
                </button>
              ))}
            </div>
          </div>
          <p className="mt-2 text-xs text-ink/60">
            {BASIS.find((b) => b.key === basis)?.hint}
          </p>
          {sells && tiers.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-brown/10 pt-3">
              <span className="text-sm text-ink/70">Untung dari harga jual</span>
              <div className="inline-flex flex-wrap rounded-full border border-brown/20 p-0.5" role="group" aria-label="Harga jual">
                {[{ id: null, name: GENERAL_TIER_LABEL }, ...tiers].map((t) => (
                  <button
                    key={t.id ?? "general"}
                    onClick={() => setSellTier(t.id)}
                    aria-pressed={sellTier === t.id}
                    className={`cursor-pointer rounded-full px-3 py-1 text-xs transition ${
                      sellTier === t.id ? "bg-ink text-cream" : "text-ink/70 hover:bg-cream-soft"
                    }`}
                  >
                    {t.name}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {tab === "hpp" && changes.length > 0 && (
        <div className="rounded-2xl border border-gold/40 bg-gold/10 p-4">
          <p className="text-sm font-semibold text-ink">
            Harga bahan berubah sejak {formatDay(alertSince)}
          </p>
          <p className="mb-2 text-xs text-ink/60">
            Harga beli terbaru dibanding harga rata-rata stok sebelum pembelian itu.
            Buka untuk melihat produk yang terkena.
          </p>
          <div className="divide-y divide-brown/10">
            {changes.map((c) => (
              <details key={c.material.id} className="group py-2">
                <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                  <FiChevronDown className="text-ink/40 transition group-open:rotate-180" aria-hidden />
                  <span className="font-medium text-ink">{c.material.name}</span>
                  <ChangeBadge change={c.change} />
                  <span className="tabular-nums text-ink/60">
                    {rp(c.before)} → <b className="text-ink">{rp(c.after)}</b>/{c.material.unit}
                  </span>
                  <span className="text-xs text-ink/50">beli {formatDay(c.date)}</span>
                </summary>
                <div className="mt-2 rounded-xl bg-cream px-3 py-1">
                  <ImpactList products={priceImpact(c.material.id, c.before, priced)} />
                </div>
              </details>
            ))}
          </div>
        </div>
      )}

      {tab === "hpp" && (
        <>
          {/* Phones: one line per flavor; tap for its sizes */}
          <div className="space-y-3 md:hidden">
            {filledSizes === 0 && (
              <button
                type="button"
                onClick={() => setTab("packaging")}
                className="flex w-full items-center gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-left text-amber-950"
              >
                <span className="flex-1">
                  <span className="block text-base font-semibold">Kemasan belum diisi</span>
                  <span className="block text-sm text-amber-900/80">HPP baru bisa dihitung setelah kemasan tiap ukuran diisi. Ketuk untuk mengisi.</span>
                </span>
                <FiChevronRight className="shrink-0 text-xl" />
              </button>
            )}
            <div className="admin-card divide-y divide-brown/10">
              {data.flavors.map((f) => {
                const cells = data.sizes.map((s) => ({ size: s, ...cellOf(f.id, s) }));
                const done = cells.flatMap((c) => (c.cost.ok ? [c.cost.hpp] : []));
                const mine = cells.flatMap((c) => (c.markup === null ? [] : [c.markup]));
                const average = mine.length ? mine.reduce((a, b) => a + b, 0) / mine.length : null;
                if (!recipes.has(f.id)) {
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setModal({ kind: "recipe", flavorId: f.id })}
                      className="flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block text-lg font-semibold text-ink">{f.name}</span>
                        <span className="block text-sm text-ink/60">Resep belum diisi</span>
                      </span>
                      <span className="flex items-center gap-1 text-base font-semibold text-terracotta">
                        <FiPlus /> Isi
                      </span>
                    </button>
                  );
                }
                return (
                  <details key={f.id} className="group">
                    <summary className="flex min-h-16 list-none items-center gap-3 px-4 py-3">
                      <span className="min-w-0 flex-1">
                        <span className="block text-lg font-semibold text-ink">{f.name}</span>
                        <span className="block text-sm text-ink/60 tabular-nums">
                          {done.length === 0
                            ? "HPP belum lengkap"
                            : done.length === 1
                              ? `HPP ${rp(done[0])}`
                              : `HPP ${rp(Math.min(...done))} – ${rp(Math.max(...done))}`}
                        </span>
                      </span>
                      {average !== null && (
                        <span className={`text-right text-sm ${markupTone(average)}`}>
                          {average < 0 ? "rugi" : "untung"}
                          <span className="block text-lg leading-tight font-semibold tabular-nums">{Math.abs(Math.round(average * 100))}%</span>
                        </span>
                      )}
                      <FiChevronDown className="shrink-0 text-xl text-ink/40 transition group-open:rotate-180" aria-hidden />
                    </summary>
                    <ul className="divide-y divide-brown/10 border-t border-brown/10 bg-cream/40">
                      {cells.map(({ size, cost, price, markup, drift }) => (
                        <li key={size.id} className="px-4 py-3">
                          <div className="flex items-baseline justify-between gap-3">
                            <span className="text-base font-semibold text-ink">
                              {size.label}
                              {netNote(size) && <span className="ml-1 text-sm font-normal text-ink/60">({netNote(size)})</span>}
                            </span>
                            {cost.ok ? (
                              <span className={`text-base font-semibold tabular-nums ${markupTone(markup)}`}>{profitText(price, cost.hpp, markup)}</span>
                            ) : (
                              <span className="text-sm text-ink/60">Belum lengkap</span>
                            )}
                          </div>
                          {cost.ok ? (
                            <p className="mt-0.5 text-sm text-ink/70 tabular-nums">
                              HPP <b className="text-ink">{rp(cost.hpp)}</b> · dijual {rp(price)}
                              <span className="block text-ink/60">
                                Bahan {rp(cost.dough - cost.other)}
                                {cost.other > 0 && ` + gas, upah, dll. ${rp(cost.other)}`} + kemasan {rp(cost.packaging)}
                                {drift ? ` · ${driftText(drift)}` : ""}
                              </span>
                            </p>
                          ) : (
                            <p className="mt-0.5 text-sm text-ink/60">{cost.missing.join(", ")}</p>
                          )}
                        </li>
                      ))}
                    </ul>
                    <div className="border-t border-brown/10 bg-cream/40 p-4">
                      <Button size="lg" variant="secondary" onClick={() => setModal({ kind: "recipe", flavorId: f.id })}>
                        <FiEdit2 /> Ubah resep {f.name}
                      </Button>
                    </div>
                  </details>
                );
              })}
            </div>
            <p className="text-sm text-ink/60">Ketuk rasa untuk melihat tiap ukuran. Persen untung dihitung dari modal (HPP).</p>
          </div>

          <div className="hidden overflow-x-auto admin-card md:block">
            <table className="w-full min-w-[900px] text-left text-sm">
              <thead className="border-b border-brown/10 text-xs uppercase tracking-wide text-ink/50">
                <tr>
                  <th className="px-4 py-3 font-medium">Rasa</th>
                  {data.sizes.map((s) => (
                    <th key={s.id} className="px-3 py-3 text-right font-medium">
                      {s.label}
                      {netNote(s) && (
                        <span className="block text-[11px] font-normal normal-case tracking-normal text-ink/45">
                          {netNote(s)}
                        </span>
                      )}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.flavors.map((f) => (
                  <tr
                    key={f.id}
                    className="border-b border-brown/5 last:border-0 hover:bg-cream-soft"
                  >
                    <td className="px-4 py-3 font-medium text-ink">{f.name}</td>
                    {data.sizes.map((s) => {
                      const { cost, price, markup, drift } = cellOf(f.id, s);
                      if (!cost.ok) {
                        return (
                          <td
                            key={s.id}
                            title={cost.missing.join("\n")}
                            className="cursor-help px-3 py-3 text-right text-xs text-ink/40"
                          >
                            Belum lengkap
                          </td>
                        );
                      }
                      return (
                        <td
                          key={s.id}
                          title={`Bahan ${rp(cost.dough - cost.other)}\nGas, upah, dll. ${rp(cost.other)}\nKemasan ${rp(cost.packaging)}\nHarga jual ${rp(price)}`}
                          className="cursor-help whitespace-nowrap px-3 py-3 text-right tabular-nums"
                        >
                          <span className="font-semibold text-ink">{rp(cost.hpp)}</span>
                          <span className={`block text-xs ${markupTone(markup)}`}>
                            {profitText(price, cost.hpp, markup)}
                          </span>
                          {drift !== 0 && (
                            <span className="block text-[11px] text-ink/45">{driftText(drift)}</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="border-t border-brown/10 px-4 py-3 text-xs text-ink/50">
              Arahkan kursor ke angka untuk melihat rinciannya. Untung = harga
              {" "}{tierName} (menu Produk) − HPP, persennya dihitung dari modal (HPP).
            </p>
          </div>

          <PriceSimulator data={priced} priceLabel={tierName} />
        </>
      )}

      {tab === "batch" && (
        <BatchProfitTab profits={batchProfits(priced, runs, profitSince, price)} flavors={data.flavors} sizes={data.sizes} days={profitDays} priceLabel={tierName} />
      )}

      {tab === "recipes" && (
        <div className="grid gap-3 lg:grid-cols-2">
          {data.flavors.map((f) => {
            const recipe = recipes.get(f.id);
            const cost = recipe ? doughCostPerKg(recipe, materials, price) : null;
            return (
              <div
                key={f.id}
                className="admin-card p-5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-ink max-md:text-lg">{f.name}</p>
                    {recipe ? (
                      <p className="mt-1 hidden text-sm text-ink/60 md:block">{describe(recipe.items)}</p>
                    ) : (
                      <p className="mt-1 text-sm text-ink/50">Resep belum diisi.</p>
                    )}
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <button
                      onClick={() => setModal({ kind: "recipe", flavorId: f.id })}
                      className={buttonClass({ variant: "secondary", size: "sm" })}
                    >
                      {recipe ? <FiEdit2 /> : <FiPlus />}
                      {recipe ? "Edit" : "Isi"}
                    </button>
                    {recipe && (
                      <button
                        onClick={() => removeRecipe(f.id, f.name)}
                        disabled={pending}
                        aria-label={`Hapus resep ${f.name}`}
                        className="cursor-pointer rounded-lg p-2.5 tap text-ink/50 transition hover:bg-red-50 hover:text-red-500"
                      >
                        {pending && deleting === f.id ? <Spinner className="h-4 w-4" /> : <FiTrash2 />}
                      </button>
                    )}
                  </div>
                </div>
                {recipe && <IngredientList items={recipe.items} materials={materials} />}
                {recipe && cost && (
                  <p className="mt-3 border-t border-brown/10 pt-3 text-sm text-ink/70">
                    Hasil {formatQty(recipe.yieldKg)} kg ·{" "}
                    {cost.missing.length > 0 ? (
                      <span className="text-terracotta">
                        {cost.missing.join(", ")}
                      </span>
                    ) : (
                      <b className="text-ink">{rp(cost.cost)}/kg</b>
                    )}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}

      {tab === "packaging" && (
        <div className="grid gap-3 lg:grid-cols-2">
          <p className="text-base text-ink/70 md:text-sm lg:col-span-2">Stok plastik dan kardus berkurang sesuai isian ini tiap kali produksi atau ubah kemasan dicatat.</p>
          {data.sizes.map((s) => {
            const items = packaging.get(s.id) ?? [];
            const cost = ingredientsCost(items, materials, price);
            return (
              <div
                key={s.id}
                className="flex items-start justify-between gap-3 admin-card p-5"
              >
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-ink max-md:text-lg">{s.label}</p>
                  <p className="text-xs text-ink/50">
                    {netKg(s) === null
                      ? "Berat isi belum diisi"
                      : `Berat isi ${fmtGrams(Math.round(netKg(s)! * 1000))}${netNote(s) ? " (beda dari label)" : ""}`}
                  </p>
                  <p className={`mt-1 text-sm text-ink/60 ${items.length > 0 ? "max-md:hidden" : ""}`}>
                    {items.length > 0 ? describe(items) : "Kemasan belum diisi."}
                  </p>
                  <IngredientList items={items} materials={materials} />
                  {items.length > 0 && (
                    <p className="mt-2 text-sm">
                      {cost.missing.length > 0 ? (
                        <span className="text-terracotta">
                          {cost.missing.join(", ")}
                        </span>
                      ) : (
                        <b className="text-ink">{rp(cost.cost)}/bungkus</b>
                      )}
                    </p>
                  )}
                </div>
                <button
                  onClick={() => setModal({ kind: "packaging", sizeId: s.id })}
                  className={buttonClass({ variant: "secondary", size: "sm", className: "shrink-0" })}
                >
                  {items.length > 0 ? <FiEdit2 /> : <FiPlus />}
                  {items.length > 0 ? "Edit" : "Isi"}
                </button>
              </div>
            );
          })}
        </div>
      )}

      {tab === "costs" && <SharedCosts costs={data.sharedCosts ?? []} hints={costHints} gas={gas} />}

      {tab === "history" && (
        <>
        <YearlyCostCard series={yearly.products} />
        <YearlyCostCard series={yearly.materials} kind="material" />
        <HistoryTab
          history={history}
          flavor={historyFlavor}
          onFlavor={setHistoryFlavor}
          current={(() => {
            const id = data.flavors.find((f) => f.name === historyFlavor)?.id;
            const recipe = id ? recipes.get(id) : undefined;
            if (!recipe) return null;
            const c = doughCostPerKg(recipe, materials, byLast);
            return c.missing.length > 0 ? null : c.cost;
          })()}
        />
        </>
      )}

      {editing && (
        <RecipeModal
          flavor={editing}
          recipe={recipes.get(editing.id)}
          others={data.flavors.flatMap((f) => {
            const recipe = recipes.get(f.id);
            return recipe && f.id !== editing.id ? [{ name: f.name, recipe }] : [];
          })}
          shared={sharedPerBatch(data.sharedCosts ?? [])}
          materials={data.materials}
          onClose={() => setModal(null)}
        />
      )}
      {editingSize && (
        <PackagingModal
          size={editingSize}
          items={packaging.get(editingSize.id) ?? []}
          materials={data.materials}
          onClose={() => setModal(null)}
        />
      )}
    </div>
    </AdminPage>
  );
}

// Phones: how much is earned on average and what still needs filling in.
function OverviewCard({
  markup,
  priced,
  recipes,
  packaging,
  onOpen,
}: {
  markup: number | null;
  priced: number; // products behind the average
  recipes: [filled: number, total: number];
  packaging: [filled: number, total: number];
  onOpen: (tab: Tab) => void;
}) {
  const rows = [
    { tab: "recipes" as const, label: "Resep", count: recipes },
    { tab: "packaging" as const, label: "Kemasan", count: packaging },
  ];
  return (
    <section className="overflow-hidden rounded-3xl bg-cream-soft shadow-xl">
      <div className="px-5 pt-4 pb-3">
        <p className="text-base text-ink/70">{markup !== null && markup < 0 ? "Rata-rata rugi" : "Rata-rata untung"}</p>
        {markup === null ? (
          <p className="text-lg leading-snug font-semibold text-ink">Belum bisa dihitung, lengkapi resep dan kemasan dulu.</p>
        ) : (
          <>
            <p className={`text-[2rem] leading-tight font-bold tabular-nums ${markupTone(markup)}`}>{Math.abs(Math.round(markup * 100))}%</p>
            <p className="text-sm text-ink/60">dari modal (HPP), {priced} produk</p>
          </>
        )}
      </div>
      <div className="grid grid-cols-2 divide-x divide-brown/10 border-t border-brown/10">
        {rows.map((r) => {
          const done = r.count[1] > 0 && r.count[0] >= r.count[1];
          return (
            <button key={r.tab} type="button" onClick={() => onOpen(r.tab)} className="flex min-h-16 items-center gap-2 px-5 py-3 text-left active:bg-cream">
              <span className="flex-1">
                <span className="block text-sm text-ink/70">{r.label} terisi</span>
                <span className="block text-lg font-semibold tabular-nums text-ink">
                  {r.count[0]} dari {r.count[1]}
                </span>
              </span>
              {done ? <FiCheckCircle className="text-xl text-olive" aria-label="Lengkap" /> : <FiChevronRight className="text-xl text-terracotta" aria-hidden />}
            </button>
          );
        })}
      </div>
    </section>
  );
}

// Phones: pick one of a few options, as big rows.
function ChoiceList<K extends string | number | null>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { key: K; label: string; hint?: string }[];
  value: K;
  onChange: (key: K) => void;
}) {
  return (
    <div role="group" aria-label={label}>
      <p className="mb-2 text-base font-medium text-ink/70">{label}</p>
      <div className="space-y-2">
        {options.map((o) => {
          const on = o.key === value;
          return (
            <button
              key={o.key ?? "none"}
              type="button"
              onClick={() => onChange(o.key)}
              aria-pressed={on}
              className={`flex min-h-12 w-full items-center gap-3 rounded-2xl border-2 px-4 py-2.5 text-left ${on ? "border-terracotta bg-terracotta/5" : "border-brown/15"}`}
            >
              <span aria-hidden className={`h-5 w-5 shrink-0 rounded-full border-2 ${on ? "border-[6px] border-terracotta" : "border-brown/30"}`} />
              <span>
                <span className="block text-base font-semibold text-ink">{o.label}</span>
                {o.hint && <span className="block text-sm text-ink/60">{o.hint}</span>}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

// Phones: a recipe's ingredients, one per line (desktop shows one sentence).
function IngredientList({ items, materials }: { items: Ingredient[]; materials: Map<number, { name: string }> }) {
  if (!items.length) return null;
  return (
    <ul className="mt-2 divide-y divide-brown/10 text-base md:hidden">
      {items.map((i) => (
        <li key={i.materialId} className="flex justify-between gap-3 py-1.5">
          <span className="min-w-0 text-ink/80">{materials.get(i.materialId)?.name ?? "?"}</span>
          <span className="shrink-0 font-medium tabular-nums text-ink">
            {formatQty(i.qty)} {i.unit}
          </span>
        </li>
      ))}
    </ul>
  );
}

// HPP per kg locked in by each production run, per flavor and per month.
function HistoryTab({
  history,
  flavor,
  onFlavor,
  current,
}: {
  history: ReturnType<typeof hppHistory>;
  flavor: string;
  onFlavor: (name: string) => void;
  current: number | null;
}) {
  if (history.points.length === 0) {
    return (
      <div className="admin-card p-10 text-center text-sm text-ink/60">
        Belum ada produksi dengan harga lengkap. HPP per kg terkunci setiap kali
        mencatat di{" "}
        <Link href="/admin/production-log" className={textLink}>
          Catat Produksi
        </Link>
        , lalu riwayatnya tampil di sini.
      </div>
    );
  }

  const flavors = history.monthly.map((m) => m.flavor);
  const points = history.points
    .filter((p) => p.flavor === flavor)
    .map((p) => ({ label: shortDay(p.date), perKg: Math.round(p.perKg), kg: p.outputKg }));
  const values = points.map((p) => p.perKg);
  const last = values[values.length - 1];
  const months = history.months.slice(-6);
  const offset = history.months.length - months.length;

  return (
    <div className="space-y-4">
      <div className="admin-card p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-semibold text-ink">HPP adonan per kg</p>
            <p className="text-xs text-ink/60">
              Satu titik per produksi, dari harga rata-rata bahan saat itu (sudah termasuk biaya lain).
            </p>
          </div>
          <Select
            label="Rasa"
            value={flavor}
            onChange={onFlavor}
            options={flavors.map((f) => ({ value: f, label: f }))}
            className="w-48"
          />
        </div>
        {points.length === 0 ? (
          <p className="py-10 text-center text-sm text-ink/50">Belum ada produksi rasa ini.</p>
        ) : (
          <>
            <HppTrendChart data={points} current={current} />
            <p className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-ink/70 tabular-nums">
              <span>
                Terakhir <b className="text-ink">{rp(last)}/kg</b>
              </span>
              <span>Terendah {rp(Math.min(...values))}/kg</span>
              <span>Tertinggi {rp(Math.max(...values))}/kg</span>
              {current !== null && (
                <span>
                  Kalau belanja hari ini <b className="text-ink">{rp(current)}/kg</b>
                </span>
              )}
            </p>
          </>
        )}
      </div>

      <div className="overflow-x-auto admin-card">
        <table className="w-full min-w-[480px] text-left text-sm">
          <caption className="px-4 pt-3 text-left text-xs text-ink/60">
            Rata-rata HPP adonan per kg per bulan (ditimbang dari kg yang diproduksi)
          </caption>
          <thead className="border-b border-brown/10 text-xs uppercase tracking-wide text-ink/50">
            <tr>
              <th className="px-4 py-3 font-medium">Rasa</th>
              {months.map((m) => (
                <th key={m} className="px-3 py-3 text-right font-medium">
                  {monthShort(m)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {history.monthly.map((row) => {
              const cells = row.perKg.slice(offset);
              return (
                <tr key={row.flavor} className="border-b border-brown/5 last:border-0">
                  <td className="px-4 py-3 font-medium text-ink">{row.flavor}</td>
                  {cells.map((v, i) => {
                    const prev = i > 0 ? cells[i - 1] : null;
                    const change = v !== null && prev ? v / prev - 1 : null;
                    return (
                      <td key={months[i]} className="whitespace-nowrap px-3 py-3 text-right tabular-nums">
                        {v === null ? (
                          <span className="text-ink/30">-</span>
                        ) : (
                          <>
                            <span className="text-ink">{rp(v)}</span>
                            {change !== null && Math.abs(change) >= 0.01 && (
                              <span className="block text-[11px] text-ink/50">
                                {change > 0 ? "▲" : "▼"} {Math.round(Math.abs(change) * 100)}%
                              </span>
                            )}
                          </>
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
