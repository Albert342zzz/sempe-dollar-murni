"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FiEdit2, FiPlus, FiTrash2 } from "react-icons/fi";
import { deleteRecipe } from "@/app/admin/recipes/actions";
import { formatRupiah } from "@/lib/flavors";
import { formatQty } from "@/lib/materials";
import {
  doughCostPerKg,
  ingredientsCost,
  marginOf,
  productCost,
  sizeKg,
  type Ingredient,
} from "@/lib/hpp";
import type { HppData } from "@/lib/hpp-data";
import { secondaryButton } from "./MaterialForms";
import { PackagingModal, RecipeModal } from "./RecipeForms";

const TABS = [
  { key: "hpp", label: "HPP & Margin" },
  { key: "recipes", label: "Resep per Rasa" },
  { key: "packaging", label: "Kemasan per Ukuran" },
] as const;

type Tab = (typeof TABS)[number]["key"];
type ModalState =
  | { kind: "recipe"; flavorId: string }
  | { kind: "packaging"; sizeId: number }
  | null;

const rp = (n: number) => formatRupiah(Math.round(n));

function marginClass(margin: number | null) {
  if (margin === null) return "text-ink/50";
  if (margin < 0) return "text-red-600";
  return margin < 0.2 ? "text-brown" : "text-olive";
}

export default function RecipeManager({ data }: { data: HppData }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [tab, setTab] = useState<Tab>("hpp");
  const [modal, setModal] = useState<ModalState>(null);

  const materials = new Map(data.materials.map((m) => [m.id, m]));
  const recipes = new Map(data.recipes.map((r) => [r.flavorId, r]));
  const packaging = new Map(data.packaging.map((p) => [p.sizeId, p.items]));
  const prices = new Map(
    data.prices.map((p) => [`${p.flavorId}:${p.sizeId}`, p.price])
  );

  const filledRecipes = data.flavors.filter((f) => recipes.has(f.id)).length;
  const filledSizes = data.packaging.filter((p) => p.items.length > 0).length;

  const cellOf = (flavorId: string, sizeId: number, label: string) => {
    const cost = productCost(
      recipes.get(flavorId),
      packaging.get(sizeId) ?? [],
      sizeKg(label),
      materials
    );
    const price = prices.get(`${flavorId}:${sizeId}`) ?? 0;
    return { cost, price, margin: cost.ok ? marginOf(price, cost.hpp) : null };
  };
  const marginText = (margin: number | null) =>
    margin === null ? "Harga jual 0" : `Margin ${Math.round(margin * 100)}%`;

  const describe = (items: Ingredient[]) =>
    items
      .map(
        (i) =>
          `${materials.get(i.materialId)?.name ?? "?"} ${formatQty(i.qty)} ${i.unit}`
      )
      .join(", ");

  function removeRecipe(flavorId: string, name: string) {
    if (!window.confirm(`Hapus resep ${name}?`)) return;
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

  return (
    <div className="space-y-4">
      {data.materials.length === 0 && (
        <p className="rounded-xl border border-gold/30 bg-gold/10 px-4 py-3 text-sm text-ink/70">
          Belum ada bahan.{" "}
          <Link href="/admin/materials" className="font-medium text-terracotta underline">
            Tambah Bahan Baku
          </Link>{" "}
          dulu, lalu isi resepnya di sini.
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            aria-pressed={tab === t.key}
            className={`cursor-pointer rounded-full border px-4 py-1.5 text-sm transition ${
              tab === t.key
                ? "border-terracotta bg-terracotta text-white"
                : "border-brown/20 text-ink/70 hover:bg-cream"
            }`}
          >
            {t.label}
          </button>
        ))}
        <span className="text-xs text-ink/50">
          Resep {filledRecipes}/{data.flavors.length} · Kemasan {filledSizes}/
          {data.sizes.length}
        </span>
      </div>

      {tab === "hpp" && (
        <>
          {/* Phones: one card per flavor; tap a size for the breakdown */}
          <div className="space-y-3 md:hidden">
            {data.flavors.map((f) => (
              <div
                key={f.id}
                className="rounded-2xl border border-brown/15 bg-cream p-4"
              >
                <p className="mb-2 font-semibold text-ink">{f.name}</p>
                {!recipes.has(f.id) ? (
                  <div className="flex items-center justify-between gap-3 text-sm">
                    <span className="text-ink/50">Resep belum diisi.</span>
                    <button
                      onClick={() => setModal({ kind: "recipe", flavorId: f.id })}
                      className={secondaryButton}
                    >
                      <FiPlus /> Isi resep
                    </button>
                  </div>
                ) : (
                <div className="divide-y divide-brown/10">
                  {data.sizes.map((s) => {
                    const { cost, price, margin } = cellOf(f.id, s.id, s.label);
                    return (
                      <details key={s.id} className="group py-2">
                        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm">
                          <span className="text-ink/70">{s.label}</span>
                          {cost.ok ? (
                            <span className="text-right tabular-nums">
                              <b className="text-ink">{rp(cost.hpp)}</b>{" "}
                              <span className={`text-xs ${marginClass(margin)}`}>
                                · {marginText(margin)}
                              </span>
                            </span>
                          ) : (
                            <span className="text-xs text-ink/40">Belum lengkap</span>
                          )}
                        </summary>
                        <p className="mt-1 text-xs text-ink/60">
                          {cost.ok
                            ? `Adonan ${rp(cost.dough)} · Kemasan ${rp(
                                cost.packaging
                              )} · Harga jual ${rp(price)}`
                            : cost.missing.join(", ")}
                        </p>
                      </details>
                    );
                  })}
                </div>
                )}
              </div>
            ))}
            <p className="text-xs text-ink/50">
              Ketuk ukuran untuk melihat rinciannya. Margin dihitung dari harga
              jual di menu Produk.
            </p>
          </div>

          <div className="hidden overflow-x-auto rounded-2xl border border-brown/15 bg-cream md:block">
            <table className="w-full min-w-[900px] text-left text-sm">
              <thead className="border-b border-brown/10 text-xs uppercase tracking-wide text-ink/50">
                <tr>
                  <th className="px-4 py-3 font-medium">Rasa</th>
                  {data.sizes.map((s) => (
                    <th key={s.id} className="px-3 py-3 text-right font-medium">
                      {s.label}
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
                      const { cost, price, margin } = cellOf(f.id, s.id, s.label);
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
                          title={`Adonan ${rp(cost.dough)}\nKemasan ${rp(cost.packaging)}\nHarga jual ${rp(price)}`}
                          className="cursor-help whitespace-nowrap px-3 py-3 text-right tabular-nums"
                        >
                          <span className="font-semibold text-ink">{rp(cost.hpp)}</span>
                          <span className={`block text-xs ${marginClass(margin)}`}>
                            {marginText(margin)}
                          </span>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="border-t border-brown/10 px-4 py-3 text-xs text-ink/50">
              Arahkan kursor ke angka untuk melihat rinciannya. Margin dihitung
              dari harga jual di menu Produk.
            </p>
          </div>
        </>
      )}

      {tab === "recipes" && (
        <div className="grid gap-3 lg:grid-cols-2">
          {data.flavors.map((f) => {
            const recipe = recipes.get(f.id);
            const cost = recipe ? doughCostPerKg(recipe, materials) : null;
            return (
              <div
                key={f.id}
                className="rounded-2xl border border-brown/15 bg-cream p-5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-ink">{f.name}</p>
                    {recipe ? (
                      <p className="mt-1 text-sm text-ink/60">
                        {describe(recipe.items)}
                      </p>
                    ) : (
                      <p className="mt-1 text-sm text-ink/50">Resep belum diisi.</p>
                    )}
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <button
                      onClick={() => setModal({ kind: "recipe", flavorId: f.id })}
                      className={secondaryButton}
                    >
                      {recipe ? <FiEdit2 /> : <FiPlus />}
                      {recipe ? "Edit" : "Isi"}
                    </button>
                    {recipe && (
                      <button
                        onClick={() => removeRecipe(f.id, f.name)}
                        disabled={pending}
                        aria-label={`Hapus resep ${f.name}`}
                        className="cursor-pointer rounded-lg p-2.5 text-ink/50 transition hover:bg-red-50 hover:text-red-500"
                      >
                        <FiTrash2 />
                      </button>
                    )}
                  </div>
                </div>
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
          {data.sizes.map((s) => {
            const items = packaging.get(s.id) ?? [];
            const cost = ingredientsCost(items, materials);
            return (
              <div
                key={s.id}
                className="flex items-start justify-between gap-3 rounded-2xl border border-brown/15 bg-cream p-5"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-ink">{s.label}</p>
                  <p className="mt-1 text-sm text-ink/60">
                    {items.length > 0 ? describe(items) : "Kemasan belum diisi."}
                  </p>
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
                  className={`${secondaryButton} shrink-0`}
                >
                  {items.length > 0 ? <FiEdit2 /> : <FiPlus />}
                  {items.length > 0 ? "Edit" : "Isi"}
                </button>
              </div>
            );
          })}
        </div>
      )}

      {editing && (
        <RecipeModal
          flavor={editing}
          recipe={recipes.get(editing.id)}
          others={data.flavors.flatMap((f) => {
            const recipe = recipes.get(f.id);
            return recipe && f.id !== editing.id ? [{ name: f.name, recipe }] : [];
          })}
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
  );
}
