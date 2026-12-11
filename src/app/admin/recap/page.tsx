import Link from "next/link";
import { FiArrowRight, FiChevronLeft, FiChevronRight } from "react-icons/fi";
import { ALLOW_FUTURE_ENTRY, currentYearMonth, maxEntryDate } from "@/lib/sales-month";
import { startedMonths, type YearView } from "@/lib/history";
import { cashViews, debtViews, hppViews, materialViews, salesViews } from "@/lib/history-data";
import YearTable from "@/components/Admin/YearTable";

export const dynamic = "force-dynamic";

const TABS = [
  { key: "penjualan", label: "Penjualan", title: "Penjualan per bulan", load: salesViews, empty: { text: "Belum ada penjualan.", href: "/admin/sales", link: "Catat nota" } },
  { key: "piutang", label: "Piutang", title: "Sisa piutang di akhir bulan", load: debtViews, empty: { text: "Tidak ada piutang.", href: "/admin/sales/piutang", link: "Buka Piutang" } },
  { key: "kas", label: "Kas & Bank", title: "Kas & bank per bulan", load: cashViews, empty: { text: "Belum ada akun kas atau bank.", href: "/admin/accounts", link: "Tambah di Kas & Bank" } },
  { key: "bahan", label: "Harga Bahan", title: "Harga & stok bahan per bulan", load: materialViews, empty: { text: "Belum ada bahan.", href: "/admin/materials", link: "Buka Bahan Baku" } },
  { key: "hpp", label: "HPP", title: "HPP per bulan", load: hppViews, empty: { text: "Belum ada resep.", href: "/admin/recipes", link: "Isi Resep & HPP" } },
] as const;
type TabKey = (typeof TABS)[number]["key"];

// Tables that already show a whole year elsewhere.
const ELSEWHERE = [
  { href: "/admin/profit", label: "Laba Rugi", text: "Penjualan, biaya, dan sisa per bulan" },
  { href: "/admin/cashbook", label: "Buku Kas → Rekap", text: "Pengeluaran per kategori per bulan" },
];

export default async function RecapPage({ searchParams }: { searchParams: Promise<{ y?: string; tab?: string }> }) {
  const params = await searchParams;
  const thisYear = currentYearMonth().year;
  const maxYear = ALLOW_FUTURE_ENTRY ? thisYear + 1 : thisYear;
  const asked = Number(params.y);
  const year = Number.isInteger(asked) && asked >= 2020 && asked <= maxYear ? asked : thisYear;
  const tab = TABS.find((t) => t.key === params.tab) ?? TABS[0];
  const months = startedMonths(year, maxEntryDate());
  const views: YearView[] = await tab.load(year, months);

  const href = (y: number, t: TabKey) => `/admin/recap?y=${y}&tab=${t}`;
  const navLink = "rounded-lg p-2 text-ink/60 transition hover:bg-cream hover:text-ink";

  return (
    <div className="p-4 sm:p-6 md:p-8">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-ink">Rekap Tahunan</h1>
          <p className="text-sm text-ink/60">
            Semua bulan dalam satu layar: bandingkan bulan ini dengan bulan-bulan sebelumnya tanpa membuka satu per satu.
          </p>
        </div>
        <div className="flex items-center gap-1">
          {year > 2020 ? (
            <Link href={href(year - 1, tab.key)} aria-label="Tahun sebelumnya" className={navLink}>
              <FiChevronLeft />
            </Link>
          ) : (
            <span className="p-2 text-ink/20" aria-hidden><FiChevronLeft /></span>
          )}
          <span className="min-w-16 text-center font-medium text-ink">{year}</span>
          {year < maxYear ? (
            <Link href={href(year + 1, tab.key)} aria-label="Tahun berikutnya" className={navLink}>
              <FiChevronRight />
            </Link>
          ) : (
            <span className="p-2 text-ink/20" aria-hidden><FiChevronRight /></span>
          )}
        </div>
      </div>

      <nav className="mb-4 flex flex-wrap gap-2" aria-label="Rekap">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={href(year, t.key)}
            aria-current={t.key === tab.key ? "page" : undefined}
            className={`rounded-full border px-4 py-1.5 text-sm transition ${
              t.key === tab.key ? "border-terracotta bg-terracotta text-white" : "border-brown/20 text-ink/70 hover:bg-cream"
            }`}
          >
            {t.label}
          </Link>
        ))}
      </nav>

      {views.length === 0 ? (
        <div className="rounded-2xl border border-brown/15 bg-cream p-10 text-center text-sm text-ink/60">
          {tab.empty.text}{" "}
          <Link href={tab.empty.href} className="font-medium text-terracotta underline">
            {tab.empty.link}
          </Link>
        </div>
      ) : (
        <YearTable key={`${tab.key}-${year}`} views={views} months={months} year={year} title={`${tab.title} ${year}`} filename={`rekap-${tab.key}`} />
      )}

      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        {ELSEWHERE.map((e) => (
          <Link
            key={e.href}
            href={`${e.href}${e.href === "/admin/profit" ? `?y=${year}` : ""}`}
            className="group flex items-center justify-between gap-3 rounded-2xl border border-brown/15 bg-cream p-4 transition hover:border-terracotta/40"
          >
            <span>
              <span className="block font-medium text-ink">{e.label}</span>
              <span className="block text-sm text-ink/60">{e.text}</span>
            </span>
            <FiArrowRight className="shrink-0 text-ink/40 transition group-hover:translate-x-0.5 group-hover:text-terracotta" aria-hidden />
          </Link>
        ))}
      </div>
    </div>
  );
}
