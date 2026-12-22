import { currentYearMonth, defaultEntryDate, maxEntryDate, monthRange } from "@/lib/sales-month";
import { balances, periodFlows } from "@/lib/accounts";
import { loadAccounts, loadFlows } from "@/lib/accounts-data";
import AccountsBoard, { type AccountCard } from "@/components/Admin/AccountsBoard";
import MonthNav, { parseMonthParam, ymParam } from "@/components/Admin/MonthNav";

export const dynamic = "force-dynamic";

export default async function AccountsPage({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  const ym = parseMonthParam((await searchParams).m, currentYearMonth());
  const { first, last } = monthRange(ym);
  const accounts = await loadAccounts();
  const since = accounts.reduce((min, a) => (a.openingDate < min ? a.openingDate : min), first);
  const flows = await loadFlows(since);

  const now = balances(accounts, flows);
  const atMonthEnd = balances(accounts, flows, last);
  const month = periodFlows(accounts, flows, first, last);

  const cards: AccountCard[] = accounts.map((a) => ({
    ...a,
    balance: now.get(a.id) ?? 0,
    monthEnd: atMonthEnd.get(a.id) ?? 0,
    monthIn: month.get(a.id)?.in ?? 0,
    monthOut: month.get(a.id)?.out ?? 0,
  }));
  const journal = [...month.entries()]
    .flatMap(([id, m]) => m.flows.map((f) => ({ ...f, accountId: id })))
    .sort((a, b) => b.date.localeCompare(a.date) || b.amount - a.amount);

  return (
    <div className="p-4 sm:p-6 md:p-8">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-ink">Kas &amp; Bank</h1>
          <p className="text-sm text-ink/60">
            Saldo dihitung otomatis dari penjualan, pelunasan piutang, Buku Kas, dan pembelian bahan. Catat di sini pemasukan lain,
            transfer antar akun, dan penyesuaian saldo.
          </p>
        </div>
        <MonthNav basePath="/admin/accounts" ym={ym} />
      </div>
      <AccountsBoard key={ymParam(ym)} accounts={cards} journal={journal} defaultDate={defaultEntryDate(ym)} maxDate={maxEntryDate()} year={ym.year} />
    </div>
  );
}
