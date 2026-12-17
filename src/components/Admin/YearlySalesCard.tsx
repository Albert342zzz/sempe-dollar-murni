// "Penjualan per Tahun": every year in one chart, the old workbooks' archive
// included. Shared by the dashboard and the analytics page.

import { YearlySalesChart } from "@/components/Admin/charts/SalesCharts";
import { formatRupiah } from "@/lib/flavors";
import type { YearTotal } from "@/lib/archive/merge";

export default function YearlySalesCard({ years, thisYear }: { years: YearTotal[]; thisYear: number }) {
  if (years.length < 2) return null;
  const data = years.map((y) => ({
    year: y.year,
    archive: y.archiveAmount,
    web: y.amount - y.archiveAmount,
    // The current year is still running; other short years have months missing.
    partial: y.year !== thisYear && y.months < 12,
  }));
  const best = years.reduce((b, y) => (y.amount > b.amount ? y : b), years[0]);
  const hasArchive = years.some((y) => y.archiveMonths > 0);
  const partial = data.filter((d) => d.partial).map((d) => d.year);

  return (
    <div className="mt-6 rounded-2xl border border-brown/15 bg-cream p-4 sm:p-6">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-ink">Penjualan per Tahun</h2>
          <p className="text-sm text-ink/50">
            {years[0].year}–{years[years.length - 1].year} · tahun terbaik {best.year} ({formatRupiah(best.amount)})
          </p>
        </div>
        {hasArchive && (
          <p className="flex items-center gap-3 text-xs text-ink/60">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#c9a98f]" /> Arsip pembukuan lama
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#b8623d]" /> Pembukuan web
            </span>
          </p>
        )}
      </div>
      <YearlySalesChart data={data} />
      {partial.length > 0 && (
        <p className="mt-3 text-xs text-ink/50">
          Tidak semua bulan tercatat di {partial.join(", ")}, jadi totalnya lebih kecil dari penjualan sebenarnya.
        </p>
      )}
    </div>
  );
}
