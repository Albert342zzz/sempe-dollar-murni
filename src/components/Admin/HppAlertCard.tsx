import Link from "next/link";
import { FiArrowRight } from "react-icons/fi";
import { formatRupiah } from "@/lib/flavors";
import { loadHppData } from "@/lib/hpp-data";
import {
  byLast,
  markupOf,
  netKg,
  priceChanges,
  priceImpact,
  productCost,
  tierPrices,
} from "@/lib/hpp";
import { GENERAL_TIER_LABEL } from "@/lib/price-tiers";
import { daysBefore, formatDay, todayWib } from "@/lib/materials";
import { ChangeBadge, markupTone } from "./PriceImpact";

const rp = (n: number) => formatRupiah(Math.round(n));
const pct = (n: number | null) => (n === null ? "-" : `${Math.round(n * 100)}%`);

// Dashboard card: recent material price moves and today's thinnest profits.
export default async function HppAlertCard() {
  const data = await loadHppData();
  const since = daysBefore(todayWib(), 30);
  const changes = priceChanges(data.materials, since).slice(0, 5);

  const materials = new Map(data.materials.map((m) => [m.id, m]));
  const recipes = new Map(data.recipes.map((r) => [r.flavorId, r]));
  const packaging = new Map(data.packaging.map((p) => [p.sizeId, p.items]));
  // Every price list: general and each group. A product shows its thinnest one.
  const lists = [
    { name: GENERAL_TIER_LABEL, prices: data.prices },
    ...(data.tiers ?? []).map((t) => ({ name: t.name, prices: tierPrices(data, t.id) })),
  ].map((l) => ({ name: l.name, prices: new Map(l.prices.map((p) => [`${p.flavorId}:${p.sizeId}`, p.price])) }));
  const margins = data.flavors
    .flatMap((f) =>
      data.sizes.map((s) => {
        const cost = productCost(
          recipes.get(f.id),
          packaging.get(s.id) ?? [],
          netKg(s),
          materials,
          byLast
        );
        if (!cost.ok) return null;
        let worst: { name: string; hpp: number; price: number; markup: number; list: string } | null = null;
        for (const l of lists) {
          const price = l.prices.get(`${f.id}:${s.id}`) ?? 0;
          const markup = markupOf(price, cost.hpp);
          if (markup !== null && (!worst || markup < worst.markup)) {
            worst = { name: `${f.name} ${s.label}`, hpp: cost.hpp, price, markup, list: l.name };
          }
        }
        return worst;
      })
    )
    .filter((x) => x !== null)
    .sort((a, b) => a.markup - b.markup)
    .slice(0, 3);
  const multiList = lists.length > 1;

  if (changes.length === 0 && margins.length === 0) return null;

  return (
    <div className="mt-6 grid gap-4 lg:grid-cols-2">
      {changes.length > 0 && (
        <section className="rounded-2xl border border-gold/40 bg-gold/10 p-5">
          <h2 className="font-semibold text-ink">Harga bahan berubah</h2>
          <p className="mb-3 text-xs text-ink/60">
            Sejak {formatDay(since)}, dibanding harga rata-rata stok sebelumnya.
          </p>
          <ul className="divide-y divide-brown/10 text-sm">
            {changes.map((c) => {
              const hit = priceImpact(c.material.id, c.before, data);
              const worst = hit[0];
              return (
                <li key={c.material.id} className="py-2">
                  <p className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-ink">{c.material.name}</span>
                    <ChangeBadge change={c.change} />
                    <span className="tabular-nums text-ink/60">
                      {rp(c.before)} → {rp(c.after)}/{c.material.unit}
                    </span>
                  </p>
                  {worst && (
                    <p className="mt-0.5 text-xs text-ink/60">
                      {hit.length} produk terdampak · untung terendah{" "}
                      <b className={markupTone(worst.markupAfter)}>{pct(worst.markupAfter)}</b>{" "}
                      ({worst.flavor} {worst.size})
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
          <Link
            href="/admin/recipes"
            className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-terracotta hover:underline"
          >
            Lihat dampaknya <FiArrowRight />
          </Link>
        </section>
      )}

      {margins.length > 0 && (
        <section className="rounded-2xl border border-brown/15 bg-cream p-5">
          <h2 className="font-semibold text-ink">Untung paling tipis</h2>
          <p className="mb-3 text-xs text-ink/60">
            Kalau belanja bahan hari ini (harga beli terbaru). Untung dihitung dari modal (HPP).
          </p>
          <ul className="divide-y divide-brown/10 text-sm">
            {margins.map((m) => (
              <li key={m.name} className="flex items-baseline justify-between gap-3 py-2">
                <span className="text-ink">{m.name}</span>
                <span className="text-right tabular-nums">
                  <b className={markupTone(m.markup)}>{pct(m.markup)}</b>
                  <span className="block text-xs text-ink/50">
                    HPP {rp(m.hpp)} · {multiList ? `harga ${m.list}` : "jual"} {rp(m.price)} · untung {rp(m.price - m.hpp)}
                  </span>
                </span>
              </li>
            ))}
          </ul>
          <Link
            href="/admin/recipes"
            className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-terracotta hover:underline"
          >
            Semua HPP &amp; untung <FiArrowRight />
          </Link>
        </section>
      )}
    </div>
  );
}
