import { describe, expect, it } from "vitest";
import { kasAt, kasPeriod, type Flow, type KasOpening } from "./kas";
import { kasViews } from "./kas-views";

const opening: KasOpening = { balance: 1000, date: "2027-01-01" };
const flows: Flow[] = [
  { date: "2026-12-31", amount: 999, source: "sale", label: "before the opening" },
  { date: "2027-01-01", amount: 300, source: "sale", label: "on the opening day" },
  { date: "2027-01-03", amount: -100, source: "expense", label: "gas" },
  { date: "2027-01-31", amount: -250, source: "purchase", label: "flour" },
  { date: "2027-02-01", amount: 50, source: "payment", label: "paid later" },
  { date: "2027-02-02", amount: -40, source: "out", label: "taken out" },
];

describe("kas", () => {
  it("is the opening balance plus everything since, the opening day included", () => {
    expect(kasAt(opening, flows)).toBe(960);
    expect(kasAt(opening, flows, "2027-01-31")).toBe(950);
    expect(kasAt(opening, flows, "2027-01-01")).toBe(1300);
  });

  it("is unknown without an opening balance, or before it", () => {
    expect(kasAt(null, flows)).toBeNull();
    expect(kasAt(opening, flows, "2026-12-31")).toBeNull();
  });

  it("a month adds up: start + in − out = end, and the next month starts there", () => {
    const jan = kasPeriod(opening, flows, "2027-01-01", "2027-01-31");
    const feb = kasPeriod(opening, flows, "2027-02-01", "2027-02-28");
    expect(jan).toMatchObject({ start: 1000, in: 300, out: 350, end: 950 });
    expect(jan.bySource).toMatchObject({ sale: 300, expense: 100, purchase: 250, payment: 0 });
    expect(feb).toMatchObject({ start: 950, in: 50, out: 40, end: 960 });
    expect(jan.flows.map((f) => f.date)).toEqual(["2027-01-31", "2027-01-03", "2027-01-01"]);
  });

  it("an opening in the middle of a month starts that month with the opening balance", () => {
    const mid = kasPeriod({ balance: 500, date: "2027-01-03" }, flows, "2027-01-01", "2027-01-31");
    expect(mid).toMatchObject({ start: 500, in: 0, out: 350, end: 150 });
  });

  it("without an opening balance the money in and out still show", () => {
    expect(kasPeriod(null, flows, "2027-01-01", "2027-01-31")).toMatchObject({ start: null, in: 300, out: 350, end: null });
  });

  it("year tables: months before the opening stay blank, unused sources are left out", () => {
    const [kas, moneyIn, moneyOut] = kasViews({ balance: 1200, date: "2027-02-01" }, flows, 2027, [1, 2]);
    expect(kas.rows[0].values.slice(0, 3)).toEqual([null, 1210, null]);
    expect(moneyIn.rows.map((r) => [r.label, r.values[0], r.values[1]])).toEqual([["Pelunasan piutang", null, 50]]);
    expect(moneyOut.rows.map((r) => r.label)).toEqual(["Pengeluaran lain"]);
  });
});
