import { describe, expect, it } from "vitest";
import { wageNote, wageNow, wageOn, wageSum } from "./attendance";

const wages = [{ from: "2027-01-10", amount: 70_000 }, { from: "2027-01-01", amount: 60_000 }];

describe("daily wages", () => {
  it("uses the wage of that day, also after a raise", () => {
    expect(wageOn(wages, "2026-12-31")).toBe(60_000); // before the first one: that one
    expect(wageOn([], "2026-12-31")).toBeNull();
    expect(wageOn(wages, "2027-01-09")).toBe(60_000);
    expect(wageOn(wages, "2027-01-10")).toBe(70_000);
    expect(wageNow(wages)?.amount).toBe(70_000);
    expect(wageNow([])).toBeNull();
  });

  it("adds up the days and keeps what was really paid", () => {
    const days = [
      { employeeId: 1, date: "2027-01-08", paid: 50_000 }, // paid before the wage was corrected
      { employeeId: 1, date: "2027-01-09", paid: null },
      { employeeId: 1, date: "2027-01-10", paid: null },
    ];
    expect(wageSum(days, wages)).toEqual({ days: 3, total: 180_000, paid: 50_000, unpaidDays: 2, unpaid: 130_000, noWage: 0 });
    expect(wageSum(days, [])).toMatchObject({ total: 50_000, unpaid: 0, noWage: 2 });
  });

  it("writes who was paid in the cash book", () => {
    expect(wageNote([{ name: "Ani", days: 1 }, { name: "Budi", days: 3 }])).toContain("Budi");
  });
});
