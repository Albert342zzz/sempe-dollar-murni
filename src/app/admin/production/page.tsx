import Link from "next/link";
import { FiPackage, FiFileText, FiUploadCloud } from "react-icons/fi";
import { getProductionPlan, type PlanItem } from "@/lib/production-plan";
import ProductionInsightButton from "@/components/Admin/ProductionInsightButton";
import StatCard, { StatGrid } from "@/components/Admin/StatCard";
import { buttonClass } from "@/components/Button";
import AdminPage from "@/components/Admin/ui/AdminPage";

export const dynamic = "force-dynamic";

function PlanTable({
  title,
  head,
  items,
}: {
  title: string;
  head: string;
  items: PlanItem[];
}) {
  const max = Math.max(1, ...items.map((i) => i.recommended));
  return (
    <div className="min-w-0 admin-card p-4 sm:p-6">
      <h2 className="text-lg font-semibold text-ink">{title}</h2>
      <p className="mb-4 text-sm text-ink/50">
        Prakiraan jumlah untuk bulan depan (pcs)
      </p>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-brown/10 text-xs uppercase tracking-wide text-ink/50">
            <tr>
              <th className="px-2 py-2 font-medium sm:px-3">{head}</th>
              <th className="px-2 py-2 text-right font-medium sm:px-3">Bulan Lalu</th>
              <th className="hidden px-3 py-2 text-right font-medium sm:table-cell">Rata-rata</th>
              <th className="px-2 py-2 text-right font-medium sm:px-3">Disarankan</th>
            </tr>
          </thead>
          <tbody>
            {items.map((i) => {
              const delta = i.recommended - i.lastMonth;
              return (
                <tr
                  key={i.name}
                  className="border-b border-brown/5 last:border-0 hover:bg-cream-soft"
                >
                  <td className="px-2 py-2 text-ink/80 sm:px-3">{i.name}</td>
                  <td className="px-2 py-2 text-right text-ink/60 sm:px-3">
                    {i.lastMonth}
                  </td>
                  <td className="hidden px-3 py-2 text-right text-ink/60 sm:table-cell">
                    {i.average}
                  </td>
                  <td className="px-2 py-2 sm:px-3">
                    <div className="flex items-center justify-end gap-2">
                      <span className="hidden h-1.5 w-16 overflow-hidden rounded-full bg-brown/10 sm:block">
                        <span
                          className="block h-full rounded-full bg-terracotta/70"
                          style={{ width: `${(i.recommended / max) * 100}%` }}
                        />
                      </span>
                      <span className="w-10 text-right font-semibold text-ink tabular-nums">
                        {i.recommended}
                      </span>
                      {delta !== 0 && (
                        <span
                          className={`w-9 text-right text-xs tabular-nums ${
                            delta > 0 ? "text-olive" : "text-red-600"
                          }`}
                        >
                          {delta > 0 ? "+" : ""}
                          {delta}
                        </span>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default async function ProductionPage() {
  const plan = await getProductionPlan();

  return (
    <AdminPage
      title="Rencana Produksi"
      description={<>Prakiraan kebutuhan produksi bulan depan per rasa &amp; ukuran, dihitung dari penjualan sebelumnya dan musim Lebaran.</>}
      short="Perkiraan yang perlu dibuat bulan depan."
    >
      {plan.monthCount === 0 ? (
        <div className="rounded-2xl border border-dashed border-brown/25 bg-cream p-12 text-center">
          <FiFileText className="mx-auto text-4xl text-brown/50" />
          <h2 className="mt-4 text-lg font-semibold text-ink">Belum ada data</h2>
          <p className="mt-2 text-sm text-ink/60">
            Unggah minimal satu laporan penjualan untuk menyusun rencana produksi.
          </p>
          <Link
            href="/admin/reports"
            className={buttonClass({ className: "mt-6" })}
          >
            <FiUploadCloud /> Unggah Laporan
          </Link>
        </div>
      ) : (
        <>
          {/* Stats */}
          <StatGrid className="md:grid-cols-3">
            <StatCard label="Rencana Untuk" value={plan.nextLabel ?? "—"} />
            <StatCard
              label="Total Disarankan"
              value={`${plan.totalRecommended} pcs`}
              sub={
                plan.totalLastMonth > 0
                  ? `${plan.totalRecommended - plan.totalLastMonth >= 0 ? "+" : ""}${
                      plan.totalRecommended - plan.totalLastMonth
                    } pcs vs bulan lalu`
                  : undefined
              }
            />
            <StatCard
              label="Dasar Perhitungan"
              value={plan.basis === "season" ? "Musim Lebaran" : plan.basis === "trend" ? "Tren" : "1 Bulan"}
              sub={
                plan.basis === "season"
                  ? "Pola tahun-tahun sebelumnya"
                  : plan.basis === "trend"
                  ? `Regresi ${plan.monthCount} bulan`
                  : "Mengikuti bulan terakhir"
              }
            />
          </StatGrid>

          {plan.basis === "single-month" && (
            <p className="mt-4 rounded-xl border border-gold/30 bg-gold/10 px-4 py-3 text-sm text-ink/70">
              Baru ada 1 bulan data — angka ini mengikuti penjualan bulan terakhir.
              Rekomendasi akan makin akurat seiring bertambahnya laporan.
            </p>
          )}

          {plan.outlook.length > 1 && (
            <section className="mt-6 admin-card">
              <div className="p-4 sm:p-6">
                <h2 className="text-lg font-semibold text-ink">Bulan-bulan ke depan</h2>
                <p className="text-base text-ink/60 md:text-sm">Supaya stok bisa disiapkan dari sekarang.</p>
              </div>
              <ul className="divide-y divide-brown/10 border-t border-brown/10">
                {plan.outlook.map((o) => (
                  <li key={o.label} className="px-4 py-3 sm:px-6">
                    <div className="mb-1.5 flex items-baseline justify-between gap-3 text-base">
                      <span className="text-ink">{o.label}</span>
                      <b className="tabular-nums text-ink">{o.qty.toLocaleString("id-ID")} pcs</b>
                    </div>
                    <div className="h-2.5 overflow-hidden rounded-full bg-brown/10" aria-hidden>
                      <div
                        className="h-full rounded-full bg-terracotta/70"
                        style={{ width: `${(o.qty / Math.max(1, ...plan.outlook.map((x) => x.qty))) * 100}%` }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Plan tables */}
          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <PlanTable title="Per Rasa" head="Rasa" items={plan.byFlavor} />
            <PlanTable title="Per Ukuran" head="Ukuran" items={plan.bySize} />
          </div>

          {/* AI recommendation */}
          <div className="mt-6 admin-card p-4 sm:p-6">
            <div className="flex items-center gap-2">
              <FiPackage className="text-terracotta" />
              <h2 className="text-lg font-semibold text-ink">Rekomendasi AI</h2>
            </div>
            <p className="mb-4 mt-1 text-sm text-ink/50">
              Ringkasan naratif dari angka prakiraan (agregat saja).
            </p>
            <ProductionInsightButton />
          </div>
        </>
      )}
    </AdminPage>
  );
}
