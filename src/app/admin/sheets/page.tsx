import { SiGooglesheets } from "react-icons/si";
import { prisma } from "@/lib/prisma";
import { ALLOW_FUTURE_ENTRY, currentYearMonth } from "@/lib/sales-month";
import { latestBookYear } from "@/lib/book-setup";
import { todayWib } from "@/lib/materials";
import { isSheetsConfigured, serviceAccountEmail, spreadsheetUrl } from "@/lib/google-sheets";
import { isDemoMode } from "@/lib/demo/guard";
import { FINANCE_TABS } from "@/lib/finance-sheet-layout";
import { HPP_TABS } from "@/lib/hpp-sheet-layout";
import { BOOK_TABS } from "@/lib/sales-sheet-layout";
import BookSheetCard from "@/components/Admin/BookSheetCard";
import BackupCard from "@/components/Admin/BackupCard";
import AdminPage from "@/components/Admin/ui/AdminPage";
import StepNav from "@/components/Admin/ui/StepNav";

export const dynamic = "force-dynamic";

const BOOKS = [
  {
    kind: "PENJUALAN" as const,
    name: "Penjualan",
    tabs: BOOK_TABS.map((t) => t.title),
    description: "Nota, rincian, pembayaran, piutang dan toko. Mengambil data dari Sheets dilakukan di halaman Nota (tampilan komputer).",
  },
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
  const maxYear = latestBookYear(todayWib(), ALLOW_FUTURE_ENTRY);
  const asked = Number((await searchParams).y);
  const year = Number.isInteger(asked) && asked >= 2020 && asked <= maxYear ? asked : thisYear;
  const configured = isSheetsConfigured();
  const demo = isDemoMode();

  const [links, sales] = await Promise.all([
    prisma.bookSpreadsheet.findMany({ where: { year } }),
    prisma.salesSpreadsheet.findUnique({ where: { year } }),
  ]);

  return (
    <AdminPage
      title="Google Sheets"
      description={<>Web adalah buku induknya. Setiap tahun punya tiga file salinan di Google Drive (Penjualan, Keuangan, HPP) yang diisi dan dirapikan otomatis setiap ada perubahan. Tab-nya terkunci dengan peringatan supaya tidak teredit tanpa sengaja.</>}
      short="Salinan buku di Google Drive."
      nav={<StepNav unit="Tahun" label={String(year)} prev={year > 2020 ? `/admin/sheets?y=${year - 1}` : null} next={year < maxYear ? `/admin/sheets?y=${year + 1}` : null} />}
    >
      {!configured ? (
        <section className="flex items-start gap-3 admin-card p-4 text-sm text-ink/60">
          <SiGooglesheets className="mt-0.5 shrink-0 text-lg text-ink/40" />
          <p>
            Sinkron Google Sheets belum aktif{demo ? " di mode demo" : ""}. Isi <code>GOOGLE_SERVICE_ACCOUNT_EMAIL</code> dan{" "}
            <code>GOOGLE_PRIVATE_KEY</code> di pengaturan server untuk menyalakannya.
          </p>
        </section>
      ) : null}

      <div className="mt-4 grid gap-4">
        {configured &&
          BOOKS.map((b) => {
            const link = b.kind === "PENJUALAN" ? sales : links.find((l) => l.kind === b.kind);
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

      <div className="mt-4">
        <BackupCard demo={demo} />
      </div>

      <div className="mt-5 space-y-1 text-xs text-ink/60">
        <p>Saran susunan Drive: satu folder per tahun (mis. &quot;Sempe {year}&quot;) berisi ketiga file. File HPP berisi resep, jadi simpan terpisah atau bagikan seperlunya.</p>
        <p>Pembaruan otomatis menulis file tahun ini dan tahun lalu. File tahun yang lebih lama diperbarui dengan tombol <b>Perbarui sekarang</b>.</p>
      </div>
    </AdminPage>
  );
}
