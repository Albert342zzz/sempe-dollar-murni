import { prisma } from "@/lib/prisma";
import { kasAt } from "@/lib/kas";
import { loadFlows, loadKasOpening } from "@/lib/kas-data";
import { todayWib } from "@/lib/materials";

export type HomeSummary = {
  today: string; // YYYY-MM-DD (WIB)
  kas: number | null; // all the money now; null until the opening balance is filled in
  salesToday: number;
  notaToday: number;
};

// The phone home's big card: the "account balance" of the business (Kas)
// and today's sales.
export async function loadHomeSummary(): Promise<HomeSummary> {
  const today = todayWib();
  // Today's sales don't wait for the Kas.
  const receiptsToday = prisma.salesReceipt.findMany({
    where: { date: new Date(`${today}T00:00:00Z`) },
    select: { records: { select: { amount: true } } },
  });
  const kasNow = async () => {
    const opening = await loadKasOpening();
    return opening && kasAt(opening, await loadFlows(opening.date));
  };
  const [kas, receipts] = await Promise.all([kasNow(), receiptsToday]);
  return {
    today,
    kas,
    salesToday: receipts.reduce((s, r) => s + r.records.reduce((t, x) => t + x.amount, 0), 0),
    notaToday: receipts.length,
  };
}
