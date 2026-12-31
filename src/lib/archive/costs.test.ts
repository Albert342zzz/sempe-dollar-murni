// The cost history. All numbers here are made up.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { costHistory, parseCostMonths, type CostMonth } from "@/lib/archive/costs";

const month = (year: number, m: number, hpp: number, price?: number, perRecipe?: number): CostMonth => ({
  year,
  month: m,
  products: [{ flavor: "Wijen", size: "1kg", hpp, price, perRecipe }],
  materials: [],
});

describe("costHistory", () => {
  it("averages the months of a year and keeps empty years as gaps", () => {
    const [s] = costHistory([month(2010, 1, 100, 200), month(2010, 6, 140), month(2012, 3, 180, 300)], []).products;
    expect(s.years).toEqual([
      { year: 2010, cost: 120, price: 200, months: 2 },
      { year: 2011, cost: null, price: null, months: 0 },
      { year: 2012, cost: 180, price: 300, months: 1 },
    ]);
    expect(s.last).toEqual({ year: 2012, month: 3, cost: 180, price: 300 });
  });

  it("uses the web's number for a month that is in both", () => {
    const [s] = costHistory([month(2010, 1, 100), month(2011, 1, 100)], [month(2011, 1, 150), month(2012, 1, 170)]).products;
    expect(s.years.map((y) => y.cost)).toEqual([100, 150, 170]);
  });

  it("says when a recipe was divided into another number of pieces", () => {
    const [s] = costHistory([month(2010, 1, 100, 200, 10), month(2011, 4, 120, 200, 8), month(2012, 1, 120, 200, 8)], []).products;
    expect(s.recount).toEqual({ year: 2011, month: 4, from: 10, to: 8 });
    expect(costHistory([month(2010, 1, 100, 200, 10), month(2011, 4, 120)], []).products[0].recount).toBeNull();
  });

  it("puts the longest history first and leaves out single years", () => {
    const rows: CostMonth[] = [2010, 2011, 2012].map((year) => ({
      year,
      month: 1,
      products: [
        ...(year > 2010 ? [{ flavor: "Keju", size: "1kg", hpp: 9 }] : []),
        ...(year === 2012 ? [{ flavor: "Baru", size: "1kg", hpp: 9 }] : []),
        { flavor: "Wijen", size: "1kg", hpp: 9 },
      ],
      materials: [{ name: "Gula", unit: "kg", price: 5 }],
    }));
    const h = costHistory(rows, []);
    expect(h.products.map((s) => s.label)).toEqual(["Wijen", "Keju"]);
    expect(h.materials.map((s) => [s.label, s.unit])).toEqual([["Gula", "kg"]]);
  });
});

describe("parseCostMonths", () => {
  it("reads the documented example", () => {
    const { months, problems } = parseCostMonths(JSON.parse(readFileSync("docs/examples/costs.json", "utf8")));
    expect(problems).toEqual([]);
    expect(months).toHaveLength(2);
  });

  it("names what is wrong", () => {
    expect(parseCostMonths({}).problems).toHaveLength(1);
    const { problems } = parseCostMonths({
      months: [
        { year: 2015, month: 13 },
        { year: 2015, month: 1, products: [{ flavor: "Wijen", size: "1kg", hpp: 0 }], materials: [{ name: "Gula", price: 1 }] },
        { year: 2015, month: 1 },
      ],
    });
    expect(problems).toHaveLength(4);
    expect(problems[3]).toBe("2015-01: listed twice");
  });
});
