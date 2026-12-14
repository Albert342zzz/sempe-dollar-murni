import Link from "next/link";
import { FiArrowRight, FiChevronLeft, FiChevronRight } from "react-icons/fi";
import { SiGooglesheets } from "react-icons/si";
import { prisma } from "@/lib/prisma";
import { ALLOW_FUTURE_ENTRY, currentYearMonth } from "@/lib/sales-month";
import { isSheetsConfigured, serviceAccountEmail, spreadsheetUrl } from "@/lib/google-sheets";
import { isDemoMode } from "@/lib/demo/guard";
import { FINANCE_TABS } from "@/lib/finance-sheet-layout";
import { HPP_TABS } from "@/lib/hpp-sheet-layout";
import { BOOK_TABS } from "@/lib/sales-sheet-layout";
import BookSheetCard from "@/components/Admin/BookSheetCard";

export const dynamic = "force-dynamic";

const BOOKS = [
  {
    kind: "KEUANGAN" as const,
    name: "Keuangan",
    tabs: FINANCE_TABS.map((t) => t.title),
    description:
      "Pengganti sheet akuntansi: ringkasan setahun, laba rugi bulanan dalam format laporan keuangan, saldo kas & bank, piutang per akhir bulan, plus semua mutasi kas dan isi Buku Kas.",
  },
  {
    kind: "HPP" as const,
    name: "HPP",
    tabs: HPP_TABS.map((t) => t.title),
    description:
      "Pengganti sheet HPP: HPP per bulan, harga jual & untung per golongan harga, resep dan kemasan yang dihitung baris per baris, harga bahan per bulan, dan semua pembelian bahan. Berisi resep, jadi bagikan seperlunya.",
  },
];

export default async function SheetsPage({ searchParams }: { searchParams: Promise<{ y?: string }> }) {
  const thisYear = currentYearMonth().year;
  const maxYear = ALLOW_FUTURE_ENTRY ? thisYear + 1 : thisYear;
  const asked = Number((await searchParams).y);
  const year = Number.isInteger(asked) && asked >= 2020 && asked <= maxYear ? asked : thisYear;
  const configured = isSheetsConfigured();
  const demo = isDemoMode();

  const [links, sales] = await Promise.all([
    prisma.bookSpreadsheet.findMany({ where: { year } }),
    prisma.salesSpreadsheet.findUnique({ where: { year } }),
  ]);
  const navLink = "rounded-lg p-2 text-ink/60 transition hover:bg-cream hover:text-ink";

  return (
    <div className="p-4 sm:p-6 md:p-8">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div className="max-w-2xl">
          <h1 className="text-2xl font-semibold text-ink">Google Sheets</h1>
          <p className="text-sm text-ink/60">
            Web adalah buku induknya. Setiap tahun punya tiga file salinan di Google Drive (Penjualan, Keuangan, HPP) yang diisi dan
            dirapikan otomatis setiap ada perubahan. Tab-nya terkunci dengan peringatan supaya tidak teredit tanpa sengaja.
          </p>
        </div>
        <div className="flex items-center gap-1">
          {year > 2020 ? (
            <Link href={`/admin/sheets?y=${year - 1}`} aria-label="Tahun sebelumnya" className={navLink}>
              <FiChevronLeft />
            </Link>
          ) : (
            <span className="p-2 text-ink/20" aria-hidden>
              <FiChevronLeft />
            </span>
          )}
          <span className="min-w-16 text-center font-medium text-ink">{year}</span>
          {year < maxYear ? (
            <Link href={`/admin/sheets?y=${year + 1}`} aria-label="Tahun berikutnya" className={navLink}>
              <FiChevronRight />
            </Link>
          ) : (
            <span className="p-2 text-ink/20" aria-hidden>
              <FiChevronRight />
            </span>
          )}
        </div>
      </div>

      {!configured ? (
        <section className="flex items-start gap-3 rounded-2xl border border-brown/15 bg-cream p-4 text-sm text-ink/60">
          <SiGooglesheets className="mt-0.5 shrink-0 text-lg text-ink/40" />
          <p>
            Sinkron Google Sheets belum aktif{demo ? " di mode demo" : ""}. Isi <code>GOOGLE_SERVICE_ACCOUNT_EMAIL</code> dan{" "}
            <code>GOOGLE_PRIVATE_KEY</code> di pengaturan server untuk menyalakannya.
          </p>
        </section>
      ) : null}

      <div className="mt-4 grid gap-4">
        <section className="rounded-2xl border border-brown/15 bg-cream p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="flex items-center gap-2 font-semibold text-ink">
                <SiGooglesheets className="shrink-0 text-[#0f9d58]" /> Penjualan {year}
                {!sales && <span className="rounded-full bg-ink/5 px-2 py-0.5 text-xs font-normal text-ink/50">belum terhubung</span>}
              </h2>
              <p className="mt-1 text-sm text-ink/60">Nota, rincian, pembayaran, piutang dan toko. Diatur dari halaman Penjualan (ada juga impor dari Sheets).</p>
              <p className="mt-2 flex flex-wrap gap-1.5">
                {BOOK_TABS.map((t) => (
                  <span key={t.title} className="rounded-full bg-cream-soft px-2.5 py-0.5 text-xs text-ink/70">
                    {t.title}
                  </span>
                ))}
              </p>
            </div>
            <div className="flex items-center gap-3 text-sm">
              {sales && (
                <a href={spreadsheetUrl(sales.spreadsheetId)} target="_blank" rel="noopener noreferrer" className="text-terracotta hover:underline">
                  Buka file
                </a>
              )}
              <Link href="/admin/sales" className="inline-flex items-center gap-1 text-terracotta hover:underline">
                Atur di Penjualan <FiArrowRight />
              </Link>
            </div>
          </div>
        </section>

        {configured &&
          BOOKS.map((b) => {
            const link = links.find((l) => l.kind === b.kind);
            return (
              <BookSheetCard
                key={`${b.kind}-${year}`}
                kind={b.kind}
                title={`${b.name} ${year}`}
                description={b.description}
                tabs={b.tabs}
                year={year}
                serviceEmail={serviceAccountEmail()}
                sheet={
                  link
                    ? { url: spreadsheetUrl(link.spreadsheetId), lastPushedAt: link.lastPushedAt?.toISOString() ?? null, lastPushError: link.lastPushError }
                    : null
                }
                demo={demo}
              />
            );
          })}
      </div>

      <div className="mt-5 space-y-1 text-xs text-ink/60">
        <p>Saran susunan Drive: satu folder per tahun (mis. &quot;Sempe {year}&quot;) berisi ketiga file. File HPP berisi resep, jadi simpan terpisah atau bagikan seperlunya.</p>
        <p>Pembaruan otomatis menulis file tahun ini dan tahun lalu. File tahun yang lebih lama diperbarui dengan tombol <b>Perbarui sekarang</b>.</p>
      </div>
    </div>
  );
}
