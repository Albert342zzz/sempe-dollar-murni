import Link from "next/link";
import { notFound } from "next/navigation";
import { FiArrowLeft } from "react-icons/fi";
import { prisma } from "@/lib/prisma";
import { formatRupiah } from "@/lib/flavors";
import { monthLabel } from "@/lib/months";
import { aggregate } from "@/lib/sales-parser";
import { BreakdownChart } from "@/components/Admin/charts/SalesCharts";
import ProductBreakdownTable from "@/components/Admin/ProductBreakdownTable";
import {
  DeleteReportButton,
  RegenerateInsightButton,
} from "@/components/Admin/ReportControls";
import StatCard, { StatGrid } from "@/components/Admin/StatCard";
import AdminPage from "@/components/Admin/ui/AdminPage";

export const dynamic = "force-dynamic";

const fmtDate = (d: Date) => d.toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });

export default async function ReportDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const reportId = Number(id);
  if (!Number.isInteger(reportId)) notFound();

  const report = await prisma.salesReport.findUnique({
    where: { id: reportId },
    include: { records: true },
  });
  if (!report) notFound();
  const skippedRowNums = report.skippedRowNums as number[]; // JSON on MySQL

  // Re-compute aggregates from stored records (source of truth for all figures).
  const a = aggregate(
    report.records.map((r) => ({
      flavor: r.flavor,
      size: r.size,
      qty: r.qty,
      unitPrice: r.unitPrice,
      amount: r.amount,
    })),
    report.skippedRows
  );

  const period = monthLabel(report.periodMonth, report.periodYear);

  return (
    <AdminPage
      title={<>Laporan {period}</>}
      description={
        <>
          {report.filename} · diunggah {fmtDate(report.uploadedAt)}
        </>
      }
      short={`Laporan ${period}`}
      nav={
        <div className="max-md:hidden">
          <DeleteReportButton id={report.id} filename={`Laporan ${period}`} redirectTo="/admin/reports" />
        </div>
      }
    >
      <Link
        href="/admin/reports"
        className="mb-4 hidden items-center gap-2 text-sm text-ink/60 transition hover:text-terracotta md:inline-flex"
      >
        <FiArrowLeft /> Kembali ke daftar
      </Link>

      {/* Stats */}
      <StatGrid className="md:mt-6 md:grid-cols-3">
        <StatCard label="Total Penjualan" value={formatRupiah(a.totalAmount)} />
        <StatCard label="Total Terjual" value={`${a.totalQty} pcs`} />
        <StatCard label="Jenis Produk" value={String(a.byProduct.length)} sub="kombinasi rasa × ukuran" />
      </StatGrid>

      {/* AI insight */}
      <div className="mt-6 admin-card p-4 sm:p-6">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-ink">Ringkasan Insight</h2>
          <RegenerateInsightButton id={report.id} />
        </div>
        <p className="mt-3 leading-relaxed text-ink/80">
          {report.aiSummary ?? "Belum ada ringkasan."}
        </p>
      </div>

      {/* Breakdown charts */}
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <div className="admin-card p-4 sm:p-6">
          <h2 className="text-lg font-semibold text-ink">Penjualan per Rasa</h2>
          <p className="mb-5 text-sm text-ink/50">Total per rasa</p>
          <BreakdownChart data={a.byFlavor} />
        </div>
        <div className="admin-card p-4 sm:p-6">
          <h2 className="text-lg font-semibold text-ink">Penjualan per Ukuran</h2>
          <p className="mb-5 text-sm text-ink/50">Total per varian ukuran</p>
          <BreakdownChart data={a.bySize} />
        </div>
      </div>

      {/* Product table */}
      <div className="mt-6 admin-card p-4 sm:p-6">
        <h2 className="mb-4 text-lg font-semibold text-ink">
          Rincian per Produk ({a.byProduct.length})
        </h2>
        <ProductBreakdownTable rows={a.byProduct} />
        {report.skippedRows > 0 && (
          <p className="mt-3 text-xs text-ink/40">
            {report.skippedRows} baris total/rekap
            {skippedRowNums.length > 0 && (
              <>
                {" "}(baris Excel ke{" "}
                <span className="font-medium text-ink/60">
                  {skippedRowNums.join(", ")}
                </span>
                ){" "}
              </>
            )}{" "}
            diabaikan otomatis — total sudah dihitung ulang dari data penjualan,
            jadi tidak dobel.
          </p>
        )}
      </div>
    </AdminPage>
  );
}
