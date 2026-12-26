import { describe, expect, it } from "vitest";
import type { MaterialCost, RecipeData } from "@/lib/hpp";
import { LEBARAN, checkPlan, defaultStart, pastSeasons, seasonProgress, seasonShopping, seasonYear, type SeasonPlan } from "@/lib/season";

const plan: SeasonPlan = {
  year: 2027,
  lebaran: "2027-03-10",
  start: "2026-10-01",
  targets: [
    { flavorId: "a", target: 100, before: 40 },
    { flavorId: "b", target: 20, before: 0 },
  ],
};

describe("season dates", () => {
  it("works towards the next Lebaran, and the one after once it has passed", () => {
    expect(seasonYear("2026-12-26")).toBe(2027);
    expect(seasonYear("2027-03-10")).toBe(2027);
    expect(seasonYear("2027-03-11")).toBe(2028);
    expect(seasonYear("2050-01-01")).toBeNull();
  });
  it("starts stocking up five months ahead", () => {
    expect(defaultStart("2027-03-10")).toBe("2026-10-01");
    expect(defaultStart("2025-07-01")).toBe("2025-02-01");
  });
  it("moves about 11 days earlier each year", () => {
    const years = Object.keys(LEBARAN).map(Number);
    for (const y of years.slice(1)) {
      const days = (Date.parse(LEBARAN[y]) - Date.parse(LEBARAN[y - 1])) / 86_400_000;
      expect(days, String(y)).toBeGreaterThanOrEqual(353);
      expect(days, String(y)).toBeLessThanOrEqual(356);
    }
  });
});

describe("seasonProgress", () => {
  const runs = [
    { flavorId: "a", date: "2026-09-30", batches: 99 }, // before the season
    { flavorId: "a", date: "2026-12-20", batches: 14 },
    { flavorId: "a", date: "2027-01-05", batches: 6 },
    { flavorId: "b", date: "2027-01-08", batches: 25 }, // more than its target
    { flavorId: null, date: "2027-01-08", batches: 1 }, // flavor deleted since
  ];
  const p = seasonProgress(plan, runs, "2027-01-09");

  it("counts work from before the web, and recorded runs of the season only", () => {
    expect(p.flavors.map((f) => [f.flavorId, f.done, f.left])).toEqual([["a", 60, 40], ["b", 25, 0]]);
    expect(p.months).toEqual([{ month: "2026-12", batches: 14 }, { month: "2027-01", batches: 32 }]);
  });
  it("doesn't let extra of one flavor hide what another still misses", () => {
    expect(p).toMatchObject({ target: 120, done: 85, left: 40, percent: 66 });
  });
  it("gives the pace still needed and the recent one", () => {
    expect(p.daysLeft).toBe(60);
    expect(p.perDay).toBe(0.7); // 40 / 60, rounded up
    expect(p.recentPerDay).toBe(2.3); // 32 in 14 days
  });
  it("has no pace when Lebaran is here, and needs none when done", () => {
    expect(seasonProgress(plan, [], "2027-03-10").perDay).toBeNull();
    expect(seasonProgress({ ...plan, targets: [{ flavorId: "a", target: 5, before: 5 }] }, [], "2027-01-01")).toMatchObject({ perDay: 0, percent: 100 });
  });
});

describe("seasonShopping", () => {
  const flour = { id: 1, name: "Flour", unit: "kg", stock: 100, minStock: 0, avgPrice: 10, lastPrice: 12, pack: null } as unknown as MaterialCost;
  const recipe: RecipeData = { flavorId: "a", yieldKg: 10, otherCost: 0, items: [{ materialId: 1, qty: 5000, unit: "gram" }] };
  it("buys what the remaining recipes need beyond the stock", () => {
    const flavors = [{ flavorId: "a", target: 100, done: 60, left: 40 }, { flavorId: "b", target: 20, done: 0, left: 20 }];
    const { rows, noRecipe } = seasonShopping(flavors, new Map([["a", recipe]]), new Map([[1, flour]]));
    expect(rows).toMatchObject([{ need: 200, toBuy: 100, cost: 1200 }]);
    expect(noRecipe).toEqual(["b"]);
  });
});

describe("pastSeasons", () => {
  it("adds up the three months to Lebaran and skips a season with a gap", () => {
    const monthly = new Map([["2026-01", 1], ["2026-02", 2], ["2026-03", 4], ["2025-02", 9], ["2025-03", 9], ["2024-02", 1], ["2024-03", 1], ["2024-04", 1]]);
    expect(pastSeasons(monthly, 2027).map((s) => [s.year, s.amount])).toEqual([[2026, 7], [2024, 3]]);
  });
});

describe("checkPlan", () => {
  it("accepts a good plan and explains a bad one", () => {
    expect(checkPlan(plan, ["a", "b"])).toBeNull();
    expect(checkPlan(plan, ["a"])).toContain("rasa");
    expect(checkPlan({ ...plan, start: "2027-04-01" }, ["a", "b"])).toContain("sebelum Lebaran");
    expect(checkPlan({ ...plan, lebaran: "2028-03-10" }, ["a", "b"])).toContain("tahun musimnya");
    expect(checkPlan({ ...plan, targets: [{ flavorId: "a", target: 0, before: 3 }] }, ["a"])).toContain("target");
  });
});
