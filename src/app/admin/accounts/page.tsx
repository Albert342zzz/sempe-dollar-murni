import { currentYearMonth, defaultEntryDate, maxEntryDate, monthRange } from "@/lib/sales-month";
import { kasAt, kasPeriod } from "@/lib/kas";
import { loadFlows, loadKasOpening } from "@/lib/kas-data";
import KasBoard from "@/components/Admin/KasBoard";
import MonthNav, { parseMonthParam, ymParam } from "@/components/Admin/MonthNav";
import AdminPage from "@/components/Admin/ui/AdminPage";

export const dynamic = "force-dynamic";

export default async function KasPage({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  const ym = parseMonthParam((await searchParams).m, currentYearMonth());
  const { first, last } = monthRange(ym);
  const opening = await loadKasOpening();
  const flows = await loadFlows(opening && opening.date < first ? opening.date : first);

  return (
    <AdminPage
      title="Kas"
      description={<>Semua uang usaha jadi satu angka: saldo awal + uang masuk − uang keluar. Dihitung otomatis dari penjualan, pelunasan piutang, beli bahan, dan Buku Kas.</>}
      short="Uang masuk dikurangi uang keluar."
      nav={<MonthNav basePath="/admin/accounts" ym={ym} />}
    >
      <KasBoard
        key={ymParam(ym)}
        opening={opening}
        now={kasAt(opening, flows)}
        month={kasPeriod(opening, flows, first, last)}
        defaultDate={defaultEntryDate(ym)}
        maxDate={maxEntryDate()}
        year={ym.year}
      />
    </AdminPage>
  );
}
