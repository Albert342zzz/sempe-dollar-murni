import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseOpening } from "./schema";

const example = () => JSON.parse(readFileSync("docs/examples/opening.json", "utf8"));
const problems = (change: (d: ReturnType<typeof example>) => void) => {
  const d = example();
  change(d);
  const r = parseOpening(d);
  return r.ok ? [] : r.problems;
};

describe("parseOpening", () => {
  it("accepts the documented example", () => {
    expect(problems(() => {})).toEqual([]);
  });

  it("accepts a file with only some sections", () => {
    expect(parseOpening({ year: 2027, countDate: "2026-12-31" }).ok).toBe(true);
  });

  it("only takes a count on the day the books change over", () => {
    expect(problems((d) => (d.countDate = "2026-12-26"))[0]).toContain("countDate");
  });

  it("names a misspelled field instead of ignoring it", () => {
    expect(problems((d) => (d.shops[0].phone = "1"))[0]).toContain("phone");
  });

  it("finds records listed twice, whatever the case or spacing", () => {
    expect(problems((d) => d.shops.push({ name: "toko  contoh" }))).toEqual(['shops: "toko contoh" is listed twice']);
    expect(problems((d) => d.stock.push({ flavor: "wijen", size: "400GR contoh", qty: 1 }))).toHaveLength(1);
  });

  it("refuses a recipe unit the material can't be converted to", () => {
    expect(problems((d) => (d.recipes[0].items[1].unit = "liter"))).toEqual(["Wijen: Gula contoh is kept in kg, not liter"]);
  });

  it("refuses an unpaid receipt from the new year", () => {
    expect(problems((d) => (d.unpaid[0].date = "2027-01-02"))[0]).toContain("before 1 January 2027");
  });
});
