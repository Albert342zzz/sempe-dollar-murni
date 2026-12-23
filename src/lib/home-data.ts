import { prisma } from "@/lib/prisma";
import { balances } from "@/lib/accounts";
import { loadAccounts, loadFlows } from "@/lib/accounts-data";
import { todayWib } from "@/lib/materials";

export type HomeSummary = {
  today: string; // YYYY-MM-DD (WIB)
  cash: number; // money in all active Kas & Bank accounts now
  accountCount: number;
  salesToday: number;
  notaToday: number;
};

// The phone home's big card: the "account balance" of the business (all
// Kas & Bank accounts together) and today's sales.
export async function loadHomeSummary(): Promise<HomeSummary> {
  const today = todayWib();
  const accounts = (await loadAccounts()).filter((a) => !a.archived);
  const since = accounts.reduce((min, a) => (a.openingDate < min ? a.openingDate : min), today);
  const [flows, receipts] = await Promise.all([
    loadFlows(since),
    prisma.salesReceipt.findMany({
      where: { date: new Date(`${today}T00:00:00Z`) },
      select: { records: { select: { amount: true } } },
    }),
  ]);
  const now = balances(accounts, flows);
  return {
    today,
    cash: accounts.reduce((s, a) => s + (now.get(a.id) ?? 0), 0),
    accountCount: accounts.length,
    salesToday: receipts.reduce((s, r) => s + r.records.reduce((t, x) => t + x.amount, 0), 0),
    notaToday: receipts.length,
  };
}
