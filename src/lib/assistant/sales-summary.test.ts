import { describe, expect, it } from "vitest";
import { periodLabel, summarize } from "@/lib/assistant/sales-summary";

const rec = (flavor: string, size: string, qty: number, amount: number, month = 1) => ({ month, flavor, size, qty, amount });

describe("summarize", () => {
  it("reports found=false when the period has no sales", () => {
    expect(summarize({ year: 2027, month: 3 }, [], [])).toEqual({ found: false, period: periodLabel({ year: 2027, month: 3 }) });
  });

  it("adds up totals, unpaid debt and shares from stored rows", () => {
    const s = summarize(
      { year: 2027 },
      [rec("Keju", "350gr", 10, 300_000), rec("Keju", "500gr", 2, 100_000), rec("Coklat", "350gr", 4, 100_000, 3)],
      [
        { month: 3, debt: 200_000, paid: 50_000, hasCustomer: true },
        { month: 3, debt: 0, paid: 0, hasCustomer: false },
        { month: 3, debt: 10_000, paid: 20_000, hasCustomer: true }, // overpaid never counts as negative debt
      ],
    );
    expect(s).toMatchObject({
      found: true,
      period: "Tahun 2027",
      totalAmount: 500_000,
      totalQty: 16,
      monthsWithSales: ["Januari", "Maret"],
      byMonth: [
        { label: "Januari", qty: 12, amount: 400_000 },
        { label: "Maret", qty: 4, amount: 100_000 },
      ],
      receipts: { count: 3, withShop: 2, unpaidCount: 1, unpaidAmount: 150_000, onlyFromMonths: ["Maret"] },
    });
    if (!s.found) throw new Error("expected data");
    expect(s.byFlavor[0]).toEqual({ label: "Keju", qty: 12, amount: 400_000, sharePct: 80 });
    expect(s.bySize.map((b) => b.label)).toEqual(["350gr", "500gr"]);
  });

  it("says receipts are unknown, not zero, when sales came as monthly totals", () => {
    expect(summarize({ year: 2027, month: 1 }, [rec("Keju", "350gr", 1, 1000)], [])).toMatchObject({ receipts: null });
  });

  it("lists every flavor, best seller first", () => {
    const records = ["A", "B", "C", "D", "E", "F"].map((f, i) => rec(f, "350gr", 1, 1000 * (i + 1)));
    const s = summarize({ year: 2027, month: 1 }, records, []);
    if (!s.found) throw new Error("expected data");
    expect(s.byFlavor.map((f) => f.label)).toEqual(["F", "E", "D", "C", "B", "A"]);
  });
});
