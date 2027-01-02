import Link from "next/link";
import { notFound } from "next/navigation";
import { FiArrowLeft, FiChevronDown, FiChevronRight } from "react-icons/fi";
import { prisma } from "@/lib/prisma";
import { formatRupiah } from "@/lib/flavors";
import { MONTH_NAMES } from "@/lib/months";
import { ALLOW_FUTURE_ENTRY, currentYearMonth } from "@/lib/sales-month";
import { monthlyAmounts, rankShops, sumAmount } from "@/lib/shop-sales";
import { loadShopSales } from "@/lib/shop-sales-data";
import AdminPage from "@/components/Admin/ui/AdminPage";
import StatCard, { StatGrid } from "@/components/Admin/StatCard";
import StepNav from "@/components/Admin/ui/StepNav";
import { buttonClass } from "@/components/Button";

export const dynamic = "force-dynamic";

const LATEST = 8;
const TOP = 8;
const longDate = (d: Date) => d.toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

function Items({ rows }: { rows: { name: string; qty: number; amount: number }[] }) {
  return (
    <ul className="divide-y divide-brown/10">
      {rows.map((p) => (
        <li key={p.name} className="flex items-baseline justify-between gap-3 px-4 py-3">
          <span className="min-w-0 text-base text-ink [overflow-wrap:anywhere] md:text-sm">
            {p.name}
            <span className="block text-ink/60 tabular-nums">{p.qty.toLocaleString("id-ID")} pcs</span>
          </span>
          <span className="shrink-0 text-base font-semibold text-ink tabular-nums md:text-sm">{formatRupiah(p.amount)}</span>
        </li>
      ))}
    </ul>
  );
}

// One shop: sales per month, what it buys, and its latest receipts.
export default async function ShopSalesDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ y?: string }> }) {
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id < 1 || id > 2147483647) notFound();
  const { y } = await searchParams;
  const now = currentYearMonth();
  const year = /^20\d{2}$/.test(y ?? "") ? Number(y) : now.year;

  const [shop, sales, products, latest] = await Promise.all([
    prisma.salesCustomer.findUnique({ where: { id }, select: { name: true } }),
    loadShopSales({ periodYear: { in: [year - 1, year] } }, id),
    prisma.salesRecord.groupBy({
      by: ["flavor", "size"],
      where: { report: { periodYear: year }, receipt: { customerId: id } },
      _sum: { qty: true, amount: true },
    }),
    prisma.salesReceipt.findMany({
      where: { customerId: id, report: { periodYear: year } },
      select: { id: true, date: true, report: { select: { periodYear: true, periodMonth: true } }, records: { select: { qty: true, amount: true } } },
      orderBy: [{ report: { periodMonth: "desc" } }, { date: "desc" }, { id: "desc" }],
      take: LATEST,
    }),
  ]);
  if (!shop) notFound();

  const months = monthlyAmounts(sales, year);
  const top = Math.max(...months);
  const current = rankShops(sales.filter((s) => s.year === year))[0];
  const lastYear = sumAmount(sales.filter((s) => s.year === year - 1));
  const items = products
    .map((p) => ({ name: `${p.flavor} ${p.size}`, qty: p._sum.qty ?? 0, amount: p._sum.amount ?? 0 }))
    .sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name));
  const path = `/admin/sales/omset/${id}`;
  const heading = "border-b border-brown/10 px-4 py-3 text-lg font-semibold text-ink md:text-base";

  return (
    <AdminPage
      title={shop.name}
      description="Omset toko ini per bulan, barang yang dibeli, dan nota terakhirnya."
      short={<span className="text-xl font-semibold text-cream [overflow-wrap:anywhere]">{shop.name}</span>}
      className="max-w-5xl"
      nav={<StepNav unit="Tahun" label={String(year)} prev={`${path}?y=${year - 1}`} next={ALLOW_FUTURE_ENTRY || year < now.year ? `${path}?y=${year + 1}` : null} />}
    >
      <div className="space-y-5">
        <Link href={`/admin/sales/omset?y=${year}`} className={buttonClass({ variant: "secondary", className: "hidden md:inline-flex" })}>
          <FiArrowLeft /> Semua toko
        </Link>
        <StatGrid className="md:grid-cols-3">
          <StatCard label={`Omset ${year}`} value={formatRupiah(current?.amount ?? 0)} sub={`${(current?.qty ?? 0).toLocaleString("id-ID")} pcs`} />
          <StatCard label="Jumlah nota" value={String(current?.receipts ?? 0)} />
          <StatCard label={`Omset ${year - 1}`} value={formatRupiah(lastYear)} />
        </StatGrid>

        {!current ? (
          <p className="admin-card p-5 text-base text-ink/60">Toko ini belum beli di tahun {year}.</p>
        ) : (
          <>
            <section className="admin-card">
              <h2 className={heading}>Omset per bulan</h2>
              <ul className="space-y-2.5 px-4 py-4">
                {months.map((amount, i) => (
                  <li key={i} className="flex items-center gap-3 text-base md:text-sm">
                    <span className="w-10 shrink-0 text-ink/70">{MONTH_NAMES[i].slice(0, 3)}</span>
                    <span aria-hidden className="h-3 min-w-0 flex-1">
                      <span className="block h-full rounded-r bg-terracotta" style={{ width: `${(amount / top) * 100}%` }} />
                    </span>
                    <span className={`w-32 shrink-0 text-right tabular-nums ${amount ? "font-semibold text-ink" : "text-ink/40"}`}>{amount ? formatRupiah(amount) : "–"}</span>
                  </li>
                ))}
              </ul>
            </section>

            <div className="grid grid-cols-1 items-start gap-5 md:grid-cols-2">
              <section className="admin-card">
                <h2 className={heading}>Yang dibeli</h2>
                <Items rows={items.slice(0, TOP)} />
                {items.length > TOP && (
                  <details className="group border-t border-brown/10">
                    <summary className="flex min-h-12 cursor-pointer list-none items-center justify-center gap-2 px-4 text-base font-semibold text-terracotta md:text-sm">
                      <FiChevronDown aria-hidden className="transition group-open:rotate-180" /> {items.length - TOP} barang lainnya
                    </summary>
                    <Items rows={items.slice(TOP)} />
                  </details>
                )}
              </section>

              <section className="admin-card">
                <h2 className={heading}>Nota terakhir</h2>
                <ul className="divide-y divide-brown/10">
                  {latest.map((r) => (
                    <li key={r.id}>
                      <Link
                        href={`/admin/sales?y=${r.report.periodYear}&m=${r.report.periodMonth}${r.date ? `&d=${r.date.toISOString().slice(0, 10)}` : ""}`}
                        className="flex min-h-14 items-center gap-3 px-4 py-3 text-base transition hover:bg-cream-soft active:bg-cream-soft md:text-sm"
                      >
                        <span className="min-w-0 flex-1 text-ink">
                          {r.date ? longDate(r.date) : `${MONTH_NAMES[r.report.periodMonth - 1]}, tanpa tanggal`}
                          <span className="block text-ink/60 tabular-nums">{r.records.reduce((s, l) => s + l.qty, 0).toLocaleString("id-ID")} pcs</span>
                        </span>
                        <span className="shrink-0 font-semibold text-ink tabular-nums">{formatRupiah(sumAmount(r.records))}</span>
                        <FiChevronRight aria-hidden className="shrink-0 text-xl text-ink/40" />
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            </div>
          </>
        )}
      </div>
    </AdminPage>
  );
}
