import { describe, it, expect } from "vitest";
import {
  byDay,
  lineTotal,
  sortCategories,
  brandsOf,
  suggestions,
  summarize,
  yearRecap,
  type CashCategory,
  type CashEntry,
} from "./cashbook";

const cat = (id: number, name: string, group: "USAHA" | "RUMAH", sortOrder: number): CashCategory => ({
  id,
  name,
  group,
  key: null,
  hint: "",
  sortOrder,
  archived: false,
});
const categories = [cat(1, "Bahan", "USAHA", 10), cat(2, "RT", "RUMAH", 40), cat(3, "Upah", "USAHA", 20)];

let nextId = 1;
const entry = (date: string, categoryId: number, amount: number, name = "x"): CashEntry => ({
  id: nextId++,
  source: "expense",
  date,
  categoryId,
  name,
  qty: null,
  unit: "",
  unitPrice: null,
  amount,
  note: "",
  materialId: null,
});

describe("cash book", () => {
  it("orders categories by group, then position", () => {
    expect(sortCategories(categories).map((c) => c.name)).toEqual(["Bahan", "Upah", "RT"]);
  });

  it("totals per category and group", () => {
    const s = summarize(
      [entry("2026-12-01", 1, 100), entry("2026-12-01", 3, 50), entry("2026-12-02", 2, 30)],
      categories
    );
    expect(s.total).toBe(180);
    expect(s.byGroup).toEqual({ USAHA: 150, RUMAH: 30 });
    expect(s.byCategory.get(1)).toBe(100);
  });

  it("groups entries per day, newest day first", () => {
    const days = byDay([entry("2026-12-01", 1, 10), entry("2026-12-03", 1, 5), entry("2026-12-01", 2, 7)]);
    expect(days.map((d) => [d.date, d.total])).toEqual([
      ["2026-12-03", 5],
      ["2026-12-01", 17],
    ]);
  });

  it("builds a twelve-month recap with sales", () => {
    const rows = yearRecap(
      [
        { month: 1, categoryId: 1, amount: 100 },
        { month: 1, categoryId: 1, amount: 20 },
        { month: 3, categoryId: 2, amount: 5 },
      ],
      [{ month: 1, amount: 999 }]
    );
    expect(rows).toHaveLength(12);
    expect(rows[0].byCategory.get(1)).toBe(120);
    expect(rows[0].sales).toBe(999);
    expect(rows[2].total).toBe(5);
  });

  it("remembers the latest price per name", () => {
    const list = suggestions([
      { name: "Gas ", categoryId: 1, unitPrice: 19500, amount: 117000 },
      { name: "gas", categoryId: 1, unitPrice: 18000, amount: 90000 },
      { name: "belanja", categoryId: 2, unitPrice: null, amount: 45000 },
    ]);
    expect(list).toEqual([
      { name: "Gas", categoryId: 1, unitPrice: 19500, amount: 117000 },
      { name: "belanja", categoryId: 2, unitPrice: null, amount: 45000 },
    ]);
  });

  it("lists the brands bought lately, each once", () => {
    expect(brandsOf(["Cap Sapi", "cap  sapi ", "", "Cap Tani", "Cap Sapi"])).toEqual(["Cap Sapi", "Cap Tani"]);
    expect(brandsOf(["a", "b", "c"], 2)).toEqual(["a", "b"]);
  });

  it("multiplies quantity and unit price only when both are known", () => {
    expect(lineTotal(6, 19500)).toBe(117000);
    expect(lineTotal(null, 19500)).toBeNull();
    expect(lineTotal(1.5, 333)).toBe(500);
  });
});
