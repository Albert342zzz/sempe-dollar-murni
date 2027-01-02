import { describe, expect, it } from "vitest";
import { sharedPerBatch } from "./hpp";
import { isWageName, wageCost, withWages } from "./wage-cost";

const day = (date: string, paid: number | null = null) => ({ employeeId: 1, date, paid });
const wages = [{ from: "2027-01-01", amount: 50_000 }];

describe("wages in the HPP", () => {
  it("divides the wages by the recipes of the same days", () => {
    const people = [
      { wages, days: [day("2027-01-01"), day("2027-01-02", 60_000), day("2027-01-03"), day("2027-01-04")] },
      { wages: [], days: [day("2027-01-03")] }, // no wage filled in yet
    ];
    const runs = [{ date: "2027-01-01", batches: 9 }, { date: "2027-01-02", batches: 1.5 }, { date: "2027-01-03", batches: 2.5 }, { date: "2027-01-04", batches: 9 }];
    expect(wageCost(people, runs, "2027-01-02", "2027-01-03")).toEqual({ amount: 110_000, batches: 4, workDays: 2, from: "2027-01-02", to: "2027-01-03" });
  });
  it("is unknown without attendance or without production", () => {
    expect(wageCost([{ wages, days: [day("2027-01-02")] }], [], "2027-01-01", "2027-01-03")).toBeNull();
    expect(wageCost([], [{ date: "2027-01-02", batches: 2 }], "2027-01-01", "2027-01-03")).toBeNull();
  });
  it("replaces wages typed before, never both", () => {
    const typed = [{ id: 1, name: "Upah Karyawan", amount: 300_000, batches: 6 }, { id: 2, name: "Gas", amount: 20_000, batches: 2 }];
    expect(sharedPerBatch(withWages(typed, null))).toBe(60_000);
    const auto = { amount: 110_000, batches: 4, workDays: 2, from: "2027-01-02", to: "2027-01-03" };
    expect(sharedPerBatch(withWages(typed, auto))).toBe(37_500);
  });
  it("knows a wage by its name", () => {
    expect(["upah", "Upah karyawan", "GAJI harian"].every(isWageName)).toBe(true);
    expect(["Gas", "Listrik", "Gajih sapi"].some(isWageName)).toBe(false);
  });
});
