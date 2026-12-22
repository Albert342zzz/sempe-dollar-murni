import { describe, expect, it } from "vitest";
import { periodLabel, summarize } from "@/lib/assistant/sales-summary";

const rec = (flavor: string, size: string, qty: number, amount: number) => ({ flavor, size, qty, amount });

describe("summarize", () => {
  it("reports found=false when the period has no sales", () => {
    expect(summarize({ year: 2027, month: 3 }, [], [])).toEqual({ found: false, period: periodLabel({ year: 2027, month: 3 }) });
  });

  it("adds up totals, unpaid debt and shares from stored rows", () => {
    const s = summarize(
      { year: 2027 },
      [rec("Keju", "350gr", 10, 300_000), rec("Keju", "500gr", 2, 100_000), rec("Coklat", "350gr", 4, 100_000)],
      [
        { debt: 200_000, paid: 50_000, hasCustomer: true },
        { debt: 0, paid: 0, hasCustomer: false },
        { debt: 10_000, paid: 20_000, hasCustomer: true }, // overpaid never counts as negative debt
      ],
    );
    expect(s).toMatchObject({
      found: true,
      period: "Tahun 2027",
      totalAmount: 500_000,
      totalQty: 16,
      receipts: 3,
      receiptsWithShop: 2,
      unpaid: 150_000,
    });
    if (!s.found) throw new Error("expected data");
    expect(s.topFlavors[0]).toEqual({ label: "Keju", qty: 12, amount: 400_000, sharePct: 80 });
    expect(s.bySize.map((b) => b.label)).toEqual(["350gr", "500gr"]);
  });

  it("keeps only the top 5 flavors", () => {
    const records = ["A", "B", "C", "D", "E", "F"].map((f, i) => rec(f, "350gr", 1, 1000 * (i + 1)));
    const s = summarize({ year: 2027, month: 1 }, records, []);
    if (!s.found) throw new Error("expected data");
    expect(s.topFlavors.map((f) => f.label)).toEqual(["F", "E", "D", "C", "B"]);
  });
});
