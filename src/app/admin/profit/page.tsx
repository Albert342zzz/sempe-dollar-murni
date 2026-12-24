import { FiChevronDown } from "react-icons/fi";
import { formatRupiah } from "@/lib/flavors";
import { MONTH_NAMES } from "@/lib/months";
import { maxEntryDate } from "@/lib/sales-month";
import { todayWib } from "@/lib/materials";
import { loadProfitYear } from "@/lib/profit-data";
import type { MonthResult } from "@/lib/profit";
import StatCard, { StatGrid } from "@/components/Admin/StatCard";
import AdminPage from "@/components/Admin/ui/AdminPage";
import StepNav from "@/components/Admin/ui/StepNav";

export const dynamic = "force-dynamic";

export default async function ProfitPage({ searchParams }: { searchParams: Promise<{ y?: string }> }) {
  // null while future entry is allowed (testing): then every month shows.
  const limit = maxEntryDate();
  const thisYear = Number(todayWib().slice(0, 4));
  const asked = Number((await searchParams).y);
  const year = Number.isInteger(asked) && asked >= 2000 && asked <= 2100 ? asked : thisYear;

  const { results, unvalued, goodsUnvalued } = await loadProfitYear(year);

  const total = (pick: (r: MonthResult) => number) => results.reduce((s, r) => s + pick(r), 0);
  const sales = total((r) => r.sales);
  const operating = total((r) => r.operating);
  const net = total((r) => r.net);

  type Row = { label: string; pick: (r: MonthResult) => number; tone?: "head" | "sub" | "total"; hideZero?: boolean };
  const businessLabels = results[0]?.business.map((l) => l.label) ?? [];
  const householdLabels = results[0]?.household.map((l) => l.label) ?? [];
  const lineOf = (key: "business" | "household", label: string) => (r: MonthResult) => r[key].find((l) => l.label === label)?.amount ?? 0;
  const allRows: Row[] = [
    { label: "Penjualan", pick: (r) => r.sales, tone: "head" },
    { label: "Biaya usaha", pick: (r) => -r.businessTotal, tone: "head" },
    ...businessLabels.map((l) => ({ label: l, pick: (r: MonthResult) => -lineOf("business", l)(r), tone: "sub" as const, hideZero: true })),
    { label: "Perubahan stok bahan", pick: (r) => r.materialClose - r.materialOpen, tone: "sub" },
    { label: "Perubahan stok barang jadi", pick: (r) => r.goodsClose - r.goodsOpen, tone: "sub" },
    { label: "Laba usaha", pick: (r) => r.operating, tone: "total" },
    { label: "Pemasukan lain", pick: (r) => r.otherIn, tone: "sub", hideZero: true },
    { label: "Pengeluaran lain", pick: (r) => -r.otherOut, tone: "sub", hideZero: true },
    { label: "Rumah tangga", pick: (r) => -r.householdTotal, tone: "head" },
    ...householdLabels.map((l) => ({ label: l, pick: (r: MonthResult) => -lineOf("household", l)(r), tone: "sub" as const, hideZero: true })),
    { label: "Sisa", pick: (r) => r.net, tone: "total" },
  ];
  const rows = allRows.filter((row) => !row.hideZero || results.some((r) => row.pick(r) !== 0));

  const cell = (n: number) => (n === 0 ? "-" : `${n < 0 ? "−" : ""}${formatRupiah(Math.abs(n)).replace("Rp", "").trim()}`);

  return (
    <AdminPage
      title="Laba Rugi"
      description={<>Laba usaha = penjualan − biaya usaha + perubahan nilai stok. Sisa = laba usaha + pemasukan lain − pengeluaran lain − rumah tangga.</>}
      short="Untung usaha per bulan."
      nav={<StepNav unit="Tahun" label={String(year)} prev={`/admin/profit?y=${year - 1}`} next={!limit || year < thisYear ? `/admin/profit?y=${year + 1}` : null} />}
    >
      <StatGrid className="mb-6 md:grid-cols-2 lg:grid-cols-4">
        <StatCard label={`Penjualan ${year}`} value={formatRupiah(sales)} />
        <StatCard label="Laba usaha" value={formatRupiah(operating)} sub={sales ? `${Math.round((operating / sales) * 100)}% dari penjualan` : undefined} tone={operating < 0 ? "down" : "up"} />
        <StatCard label="Rumah tangga" value={formatRupiah(total((r) => r.householdTotal))} />
        <StatCard label="Sisa" value={formatRupiah(net)} tone={net < 0 ? "down" : "up"} />
      </StatGrid>

      {results.length === 0 ? (
        <div className="admin-card p-8 text-center text-sm text-ink/60">Belum ada bulan yang berjalan di {year}.</div>
      ) : (
        <>
        <div className="space-y-3 md:hidden">
          {results.toReversed().map((r, i) => (
            <details key={r.month} open={i === 0} className="group admin-card">
              <summary className="flex min-h-16 list-none items-center gap-3 px-4 py-3">
                <span className="flex-1 text-base font-semibold text-ink">{MONTH_NAMES[r.month - 1]}</span>
                <span className="text-right">
                  <span className="block text-sm text-ink/60">Sisa</span>
                  <span className={`block text-base font-semibold tabular-nums ${r.net < 0 ? "text-red-600" : "text-ink"}`}>{formatRupiah(r.net)}</span>
                </span>
                <FiChevronDown className="shrink-0 text-xl text-ink/40 transition group-open:rotate-180" aria-hidden />
              </summary>
              <dl className="border-t border-brown/10 px-4 py-2 text-base">
                {rows
                  .filter((row) => row.tone !== "sub" || row.pick(r) !== 0)
                  .map((row) => (
                    <div
                      key={row.label}
                      className={`flex justify-between gap-3 py-1.5 ${row.tone === "sub" ? "pl-4 text-ink/70" : "font-semibold text-ink"} ${row.tone === "total" ? "my-1 border-y border-brown/10" : ""}`}
                    >
                      <dt>{row.label}</dt>
                      <dd className={`tabular-nums ${row.tone === "total" && row.pick(r) < 0 ? "text-red-600" : ""}`}>{cell(row.pick(r))}</dd>
                    </div>
                  ))}
              </dl>
            </details>
          ))}
        </div>
        <div className="hidden overflow-x-auto admin-card md:block">
          <table className="w-max min-w-full text-sm">
            <thead>
              <tr className="text-xs text-ink/60">
                <th className="sticky left-0 z-10 bg-cream max-md:bg-white px-4 py-2.5 text-left font-medium">Rp</th>
                {results.map((r) => (
                  <th key={r.month} className="px-3 py-2.5 text-right font-medium">
                    {MONTH_NAMES[r.month - 1].slice(0, 3)}
                  </th>
                ))}
                <th className="px-4 py-2.5 text-right font-medium">Total</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const values = results.map(row.pick);
                const sum = values.reduce((s, v) => s + v, 0);
                const strong = row.tone === "total" || row.tone === "head";
                return (
                  <tr key={row.label} className={`border-t border-brown/10 ${row.tone === "total" ? "bg-cream-soft/70" : ""}`}>
                    <th
                      className={`sticky left-0 z-10 px-4 py-2 text-left ${row.tone === "total" ? "bg-cream-soft" : "bg-cream"} ${
                        row.tone === "sub" ? "pl-8 font-normal text-ink/70" : "font-semibold text-ink"
                      }`}
                    >
                      {row.label}
                    </th>
                    {values.map((v, i) => (
                      <td
                        key={i}
                        className={`px-3 py-2 text-right tabular-nums ${strong ? "font-semibold" : "text-ink/80"} ${row.tone === "total" && v < 0 ? "text-red-600" : ""}`}
                      >
                        {cell(v)}
                      </td>
                    ))}
                    <td className={`px-4 py-2 text-right tabular-nums ${strong ? "font-semibold" : "text-ink/80"} ${row.tone === "total" && sum < 0 ? "text-red-600" : ""}`}>
                      {cell(sum)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        </>
      )}

      <div className="mt-4 space-y-1 text-xs text-ink/60">
        <p>
          Nilai stok bahan pakai harga rata-rata saat itu; stok barang jadi pakai HPP sekarang. Supaya bulan pertama tidak terdistorsi, opname bahan dan
          barang jadi pada tanggal 1.
        </p>
        {(unvalued > 0 || goodsUnvalued > 0) && (
          <p className="text-brown">
            {unvalued > 0 && `${unvalued} bahan belum punya harga. `}
            {goodsUnvalued > 0 && `${goodsUnvalued.toLocaleString("id-ID")} pcs barang jadi belum punya HPP (resep/kemasan belum lengkap). `}
            Nilainya belum ikut dihitung.
          </p>
        )}
        <p>&quot;Penyesuaian saldo&quot; dan transfer di Kas &amp; Bank tidak masuk laba rugi.</p>
      </div>
    </AdminPage>
  );
}
