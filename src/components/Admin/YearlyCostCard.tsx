"use client";

// "HPP dari Tahun ke Tahun": one product's cost and selling price per year, the
// old workbooks included; with kind="material", one material's price. Shown on
// the dashboard and under Resep & HPP → Riwayat HPP.

import { useState } from "react";
import dynamic from "next/dynamic";
import { FiChevronDown } from "react-icons/fi";
import Select from "@/components/Select";
import Skeleton from "@/components/Skeleton";
import type { CostSeries } from "@/lib/archive/costs";
import { formatRupiah } from "@/lib/flavors";
import { markupOf } from "@/lib/hpp";
import { monthLabel } from "@/lib/months";

// The chart library is big: load it with the card, not with the page.
const YearlyCostChart = dynamic(() => import("./charts/HppCharts").then((m) => m.YearlyCostChart), {
  ssr: false,
  loading: () => <Skeleton className="h-64 rounded-xl" />,
});

const rp = (n: number) => formatRupiah(Math.round(n));

const TEXT = {
  product: { title: "HPP dari Tahun ke Tahun", cost: "HPP", pick: "Produk", about: "Modal membuat satu kemasan, dibanding harga jualnya" },
  material: { title: "Harga Bahan dari Tahun ke Tahun", cost: "Harga beli", pick: "Bahan", about: "Harga beli rata-rata tiap tahun" },
};

export default function YearlyCostCard({
  series,
  kind = "product",
  className = "",
}: {
  series: CostSeries[];
  kind?: keyof typeof TEXT;
  className?: string;
}) {
  const [picked, setPicked] = useState("");
  const s = series.find((x) => x.key === picked) ?? series[0];
  if (!s) return null;
  const text = TEXT[kind];
  const known = s.years.filter((y) => y.cost !== null);
  const first = known[0];
  const gaps = s.years.filter((y) => y.cost === null).map((y) => y.year);
  const priced = known.some((y) => y.price !== null);
  const times = s.last.cost / first.cost!;

  return (
    <div className={`admin-card p-4 sm:p-6 ${className}`}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-ink">{text.title}</h2>
          <p className="text-sm text-ink/60">{text.about}</p>
        </div>
        <Select
          label={text.pick}
          value={s.key}
          onChange={setPicked}
          options={series.map((x) => ({ value: x.key, label: `${x.label} · ${x.unit}` }))}
          className="w-full sm:w-64"
        />
      </div>

      <div className="my-4 flex flex-wrap gap-x-8 gap-y-3">
        <Figure label={`${text.cost} rata-rata ${first.year}`} value={rp(first.cost!)} />
        <Figure
          label={`${text.cost} ${monthLabel(s.last.month, s.last.year)}`}
          value={rp(s.last.cost)}
          note={times >= 1.1 ? `${times.toLocaleString("id-ID", { maximumFractionDigits: 1 })} kali lipat` : undefined}
        />
      </div>

      {priced && (
        <p className="mb-2 flex items-center gap-4 text-sm text-ink/70">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#2f7fb0]" /> Harga jual
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#b5471f]" /> {text.cost}
          </span>
        </p>
      )}
      <YearlyCostChart data={s.years} costName={text.cost} unit={s.unit} />

      {gaps.length > 0 && <p className="mt-3 text-sm text-ink/60">Tidak ada catatan untuk tahun {gaps.join(", ")}.</p>}
      {s.recount && (
        <p className="mt-3 text-sm text-ink/60">
          Mulai {monthLabel(s.recount.month, s.recount.year)}, biaya satu resep dibagi {s.recount.to} kemasan (sebelumnya{" "}
          {s.recount.from}), jadi sebagian perubahan HPP berasal dari cara hitung.
        </p>
      )}

      <details className="group mt-3 border-t border-brown/10">
        <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 text-base font-medium text-ink md:text-sm">
          Lihat angka tiap tahun
          <FiChevronDown className="text-ink/40 transition group-open:rotate-180" aria-hidden />
        </summary>
        <table className="w-full text-left text-sm tabular-nums">
          <thead className="border-b border-brown/10 text-ink/60">
            <tr>
              <th className="py-2 pr-2 font-medium">Tahun</th>
              <th className="py-2 pr-2 text-right font-medium">{text.cost}</th>
              {priced && <th className="py-2 pr-2 text-right font-medium">Harga jual</th>}
              {priced && <th className="py-2 text-right font-medium">Untung</th>}
            </tr>
          </thead>
          <tbody>
            {[...known].reverse().map((y) => {
              const markup = y.price === null ? null : markupOf(y.price, y.cost!);
              return (
                <tr key={y.year} className="border-b border-brown/5 last:border-0">
                  <td className="py-2.5 pr-2 text-ink">{y.year}</td>
                  <td className="py-2.5 pr-2 text-right text-ink">{rp(y.cost!)}</td>
                  {priced && <td className="py-2.5 pr-2 text-right text-ink">{y.price === null ? "-" : rp(y.price)}</td>}
                  {priced && <td className="py-2.5 text-right text-ink">{markup === null ? "-" : `${Math.round(markup * 100)}%`}</td>}
                </tr>
              );
            })}
          </tbody>
        </table>
        {priced && <p className="mt-2 text-sm text-ink/60">Persen untung dihitung dari HPP.</p>}
      </details>
    </div>
  );
}

function Figure({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div>
      <p className="text-sm text-ink/60">{label}</p>
      <p className="text-xl font-semibold tabular-nums text-ink">
        {value}
        {note && <span className="ml-2 text-sm font-normal text-ink/60">{note}</span>}
      </p>
    </div>
  );
}
