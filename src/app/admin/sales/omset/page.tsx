import Link from "next/link";
import { FiChevronRight } from "react-icons/fi";
import { formatRupiah } from "@/lib/flavors";
import { monthLabel } from "@/lib/months";
import { ALLOW_FUTURE_ENTRY, currentYearMonth, shiftMonth } from "@/lib/sales-month";
import { rankShops, share, sumAmount } from "@/lib/shop-sales";
import { loadShopSales } from "@/lib/shop-sales-data";
import AdminPage from "@/components/Admin/ui/AdminPage";
import MonthNav, { parseMonthParam, ymParam } from "@/components/Admin/MonthNav";
import StatCard, { StatGrid } from "@/components/Admin/StatCard";
import StepNav from "@/components/Admin/ui/StepNav";
import { PILL_ROW, pillClass } from "@/components/Admin/ui/pills";

export const dynamic = "force-dynamic";

const PATH = "/admin/sales/omset";

export default async function ShopSalesPage({ searchParams }: { searchParams: Promise<{ m?: string; y?: string }> }) {
  const params = await searchParams;
  const now = currentYearMonth();
  const yearly = /^20\d{2}$/.test(params.y ?? "");
  const ym = parseMonthParam(params.m, now);
  const year = yearly ? Number(params.y) : ym.year;
  const before = shiftMonth(ym, -1);

  const [sales, previous] = await Promise.all(
    yearly
      ? [loadShopSales({ periodYear: year }), loadShopSales({ periodYear: year - 1 })]
      : [loadShopSales({ periodYear: ym.year, periodMonth: ym.month }), loadShopSales({ periodYear: before.year, periodMonth: before.month })],
  );
  const shops = rankShops(sales);
  const total = sumAmount(shops);
  const named = shops.filter((s) => s.shopId !== null);
  const top = Math.max(0, ...shops.map((s) => s.amount));
  const period = yearly ? `tahun ${year}` : monthLabel(ym.month, ym.year);

  return (
    <AdminPage
      title="Omset per Toko"
      description="Jumlah penjualan tiap toko, dari yang terbesar. Ketuk satu toko untuk melihat rinciannya."
      short="Penjualan tiap toko, terbesar di atas."
      className="max-w-5xl"
      nav={
        yearly ? (
          <StepNav unit="Tahun" label={String(year)} prev={`${PATH}?y=${year - 1}`} next={ALLOW_FUTURE_ENTRY || year < now.year ? `${PATH}?y=${year + 1}` : null} />
        ) : (
          <MonthNav basePath={PATH} ym={ym} />
        )
      }
    >
      <div className="space-y-5">
        <div className={PILL_ROW}>
          <Link href={`${PATH}?m=${ymParam(yearly && year !== now.year ? { year, month: 12 } : yearly ? now : ym)}`} aria-current={!yearly || undefined} className={pillClass(!yearly)}>
            Per bulan
          </Link>
          <Link href={`${PATH}?y=${year}`} aria-current={yearly || undefined} className={pillClass(yearly)}>
            Per tahun
          </Link>
        </div>

        <StatGrid className="md:grid-cols-2">
          <StatCard label={`Omset ${period}`} value={formatRupiah(total)} sub={named.length > 0 ? `${named.length} toko` : undefined} />
          <StatCard label={yearly ? `Tahun ${year - 1}` : monthLabel(before.month, before.year)} value={formatRupiah(sumAmount(previous))} />
        </StatGrid>

        <section className="admin-card">
          {shops.length === 0 ? (
            <p className="p-5 text-base text-ink/60">Belum ada penjualan di {period}.</p>
          ) : (
            <ol className="divide-y divide-brown/10">
              {shops.map((s, i) => {
                const row = (
                  <>
                    <span className="w-7 shrink-0 text-center text-base font-semibold text-ink/50 tabular-nums">{s.shopId === null ? "" : i + 1}</span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                        <span className={`min-w-0 text-lg leading-tight font-semibold [overflow-wrap:anywhere] md:text-base ${s.shopId === null ? "text-ink/60 italic" : "text-ink"}`}>{s.shop}</span>
                        <span className="ml-auto text-lg leading-tight font-bold text-ink tabular-nums md:text-base">{formatRupiah(s.amount)}</span>
                      </span>
                      <span aria-hidden className="mt-2 block h-2 rounded-r bg-brown/10">
                        <span className="block h-full rounded-r bg-terracotta" style={{ width: `${top > 0 ? Math.max(1, (s.amount / top) * 100) : 0}%` }} />
                      </span>
                      <span className="mt-1.5 flex justify-between gap-3 text-base text-ink/60 tabular-nums md:text-sm">
                        <span>{[s.receipts > 0 && `${s.receipts} nota`, `${s.qty.toLocaleString("id-ID")} pcs`].filter(Boolean).join(" · ")}</span>
                        <span>{share(s.amount, total)}</span>
                      </span>
                    </span>
                  </>
                );
                return (
                  <li key={s.shopId ?? "none"}>
                    {s.shopId === null ? (
                      <div className="flex items-center gap-2 py-3.5 pr-10 pl-2">{row}</div>
                    ) : (
                      <Link href={`${PATH}/${s.shopId}?y=${year}`} className="flex items-center gap-2 py-3.5 pr-3 pl-2 transition hover:bg-cream-soft active:bg-cream-soft">
                        {row}
                        <FiChevronRight aria-hidden className="shrink-0 text-xl text-ink/40" />
                      </Link>
                    )}
                  </li>
                );
              })}
            </ol>
          )}
        </section>
      </div>
    </AdminPage>
  );
}
