import Link from "next/link";
import { FiEdit3 } from "react-icons/fi";
import { prisma } from "@/lib/prisma";
import { formatRupiah } from "@/lib/flavors";
import { monthLabel } from "@/lib/months";
import ReportUploader from "@/components/Admin/ReportUploader";
import { DeleteReportButton } from "@/components/Admin/ReportControls";
import ReportRow from "@/components/Admin/ReportRow";

export const dynamic = "force-dynamic";

function fmtDate(d: Date) {
  return d.toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export default async function ReportsPage() {
  const reports = await prisma.salesReport.findMany({
    orderBy: [{ periodYear: "desc" }, { periodMonth: "desc" }, { uploadedAt: "desc" }],
  });

  return (
    <div className="p-4 sm:p-6 md:p-8">
      <div className="mb-6">
        <h1 className="text-2xl font-semibold text-ink">Laporan Penjualan</h1>
        <p className="text-sm text-ink/60">
          Unggah rincian penjualan per bulan atau catat harian langsung di web —
          sistem menghitung lalu membuat ringkasan & grafik.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        <ReportUploader />
        <Link
          href="/admin/sales"
          className="inline-flex items-center gap-2 rounded-lg border border-brown/20 px-5 py-2.5 text-sm text-ink/80 transition hover:bg-cream-soft"
        >
          <FiEdit3 /> Catat Penjualan
        </Link>
      </div>

      <div className="mt-8">
        <h2 className="mb-3 text-lg font-semibold text-ink">Riwayat Laporan</h2>

        {reports.length === 0 ? (
          <div className="rounded-2xl border border-brown/15 bg-cream p-10 text-center text-sm text-ink/50">
            Belum ada laporan. Unggah rincian penjualan pertama kamu di atas.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-brown/15 bg-cream">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-brown/10 text-xs uppercase tracking-wide text-ink/50">
                <tr>
                  <th className="px-4 py-3 font-medium">Periode</th>
                  <th className="hidden px-4 py-3 font-medium md:table-cell">File</th>
                  <th className="px-4 py-3 font-medium text-right">Total</th>
                  <th className="hidden px-4 py-3 font-medium text-right sm:table-cell">Terjual</th>
                  <th className="px-4 py-3 font-medium" />
                </tr>
              </thead>
              <tbody>
                {reports.map((r) => (
                  <ReportRow key={r.id} href={`/admin/reports/${r.id}`}>
                    <td className="px-3 py-3 sm:px-4">
                      <Link
                        href={`/admin/reports/${r.id}`}
                        className="font-medium text-ink hover:text-terracotta"
                      >
                        {monthLabel(r.periodMonth, r.periodYear)}
                      </Link>
                      <p className="text-xs text-ink/40">
                        diunggah {fmtDate(r.uploadedAt)}
                      </p>
                      <p className="text-xs text-ink/50 sm:hidden">{r.totalQty} pcs</p>
                    </td>
                    <td className="hidden px-4 py-3 text-ink/60 md:table-cell">{r.filename}</td>
                    <td className="whitespace-nowrap px-2 py-3 text-right font-medium text-ink sm:px-4">
                      {formatRupiah(r.totalAmount)}
                    </td>
                    <td className="hidden px-4 py-3 text-right text-ink/60 sm:table-cell">
                      {r.totalQty} pcs
                    </td>
                    <td className="px-2 py-3 text-right sm:px-4">
                      <DeleteReportButton
                        id={r.id}
                        filename={monthLabel(r.periodMonth, r.periodYear)}
                      />
                    </td>
                  </ReportRow>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
