"use client";

// "Laba per Resep" under Resep & HPP: what one recipe of each flavor earns.
// Phones: one line per flavor, tap for the details; desktop: a table.

import { FiChevronDown } from "react-icons/fi";
import type { BatchProfit } from "@/lib/batch-profit";
import { formatRupiah } from "@/lib/flavors";
import type { SizeInfo } from "@/lib/hpp";
import { formatQty } from "@/lib/materials";

const rp = (n: number) => formatRupiah(Math.round(n));
const kg = (n: number) => `${formatQty(Math.round(n * 10) / 10)} kg`;
const packs = (n: number, unit = "bungkus") => `± ${formatQty(n < 10 ? Math.round(n * 10) / 10 : Math.round(n))} ${unit}`;
const tone = (n: number) => (n < 0 ? "text-red-600" : "text-olive");
const word = (n: number) => (n < 0 ? "Rugi" : "Untung");

export default function BatchProfitTab({ profits, flavors, sizes, days, priceLabel }: { profits: BatchProfit[]; flavors: { id: string; name: string }[]; sizes: SizeInfo[]; days: number; priceLabel: string }) {
  const name = new Map(flavors.map((f) => [f.id, f.name]));
  const missing = (p: BatchProfit) => (p.hasRecipe ? "Kemasan, harga bahan, atau harga jual belum lengkap" : "Resep belum diisi");
  const note = `Harga jual ${priceLabel}. "Dari produksi" memakai kemasan yang benar-benar jadi di Catat Produksi ${days} hari terakhir; sisa yang belum dikemas tidak dihitung. "Perkiraan" memakai hasil yang tertulis di resep.`;

  return (
    <div className="space-y-3">
      <div className="admin-card divide-y divide-brown/10 md:hidden">
        {profits.map((p) => {
          const best = p.real?.profit ?? p.estimate;
          if (best === null) {
            return (
              <div key={p.flavorId} className="px-4 py-3">
                <p className="text-lg font-semibold text-ink">{name.get(p.flavorId)}</p>
                <p className="text-sm text-ink/60">{missing(p)}</p>
              </div>
            );
          }
          return (
            <details key={p.flavorId} className="group">
              <summary className="flex min-h-16 list-none items-center gap-3 px-4 py-3">
                <span className="min-w-0 flex-1">
                  <span className="block text-lg font-semibold text-ink">{name.get(p.flavorId)}</span>
                  <span className="block text-sm text-ink/60">{p.real ? `dari ${p.real.runs} produksi` : "perkiraan"}</span>
                </span>
                <span className={`text-right text-sm ${tone(best)}`}>
                  {word(best)}
                  <span className="block text-lg leading-tight font-semibold tabular-nums">{rp(Math.abs(best))}</span>
                </span>
                <FiChevronDown className="shrink-0 text-xl text-ink/40 transition group-open:rotate-180" aria-hidden />
              </summary>
              <div className="space-y-4 border-t border-brown/10 bg-cream/40 px-4 py-4">
                {p.real && (
                  <div>
                    <p className="text-base font-semibold text-ink">Rata-rata 1 resep, {days} hari terakhir</p>
                    <dl className="mt-1 text-base">
                      {[
                        ["Hasil", kg(p.real.kg)],
                        ["Kalau terjual semua", rp(p.real.revenue)],
                        ["Modal", rp(p.real.cost)],
                      ].map(([label, value]) => (
                        <div key={label} className="flex justify-between gap-3 py-1">
                          <dt className="text-ink/70">{label}</dt>
                          <dd className="font-medium tabular-nums text-ink">{value}</dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                )}
                <div>
                  <p className="text-base font-semibold text-ink">Perkiraan kalau 1 resep jadi satu ukuran</p>
                  <p className="text-sm text-ink/60">Hasil menurut resep {kg(p.yieldKg ?? 0)}</p>
                  <ul className="mt-1 divide-y divide-brown/10">
                    {sizes.flatMap((s) => {
                      const x = p.sizes.get(s.id);
                      return x
                        ? [
                            <li key={s.id} className="flex items-baseline justify-between gap-3 py-2">
                              <span>
                                <span className="block text-base text-ink">{s.label}</span>
                                <span className="block text-sm text-ink/60">{packs(x.packs)}</span>
                              </span>
                              <span className={`text-base font-semibold tabular-nums ${tone(x.profit)}`}>
                                {word(x.profit)} {rp(Math.abs(x.profit))}
                              </span>
                            </li>,
                          ]
                        : [];
                    })}
                  </ul>
                </div>
              </div>
            </details>
          );
        })}
      </div>

      <div className="hidden overflow-x-auto admin-card md:block">
        <table className="w-full min-w-[880px] text-left text-sm">
          <thead className="border-b border-brown/10 text-xs text-ink/60">
            <tr>
              <th className="px-4 py-3 font-medium">Laba 1 resep</th>
              <th className="px-2 py-3 text-right font-medium">Dari produksi</th>
              {sizes.map((s) => (
                <th key={s.id} className="px-2 py-3 text-right font-medium">
                  {s.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {profits.map((p) => (
              <tr key={p.flavorId} className="border-b border-brown/5 last:border-0 hover:bg-cream-soft">
                <td className="py-3 pr-2 pl-4 font-medium text-ink">
                  {name.get(p.flavorId)}
                  <span className="block text-xs font-normal text-ink/60">{p.yieldKg === null ? "Resep belum diisi" : `resep ${kg(p.yieldKg)}`}</span>
                </td>
                <td className="px-2 py-3 text-right text-[13px] whitespace-nowrap tabular-nums" title={p.real ? `Terjual semua ${rp(p.real.revenue)}\nModal ${rp(p.real.cost)}` : undefined}>
                  {p.real ? (
                    <>
                      <span className={`font-semibold ${tone(p.real.profit)}`}>{rp(p.real.profit)}</span>
                      <span className="block text-xs text-ink/60">
                        {p.real.runs} produksi, {kg(p.real.kg)}
                      </span>
                    </>
                  ) : (
                    <span className="text-xs text-ink/60">belum ada</span>
                  )}
                </td>
                {sizes.map((s) => {
                  const x = p.sizes.get(s.id);
                  return (
                    <td key={s.id} className="px-2 py-3 text-right text-[13px] whitespace-nowrap tabular-nums" title={x ? `Terjual semua ${rp(x.revenue)}\nModal ${rp(x.cost)}` : missing(p)}>
                      {x ? (
                        <>
                          <span className={`font-semibold ${tone(x.profit)}`}>{rp(x.profit)}</span>
                          <span className="block text-xs text-ink/60">{packs(x.packs, "bks")}</span>
                        </>
                      ) : (
                        <span className="text-xs text-ink/60">belum lengkap</span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-sm text-ink/60 md:text-xs">{note}</p>
    </div>
  );
}
