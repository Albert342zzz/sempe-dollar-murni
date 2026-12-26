// The graders decide whether the assistant is right, so they are tested too.
import { describe, expect, it } from "vitest";
import { cases } from "./cases";
import { frozenSalesSummary, sales, unpaid, receipts } from "./dataset";
import { inventedCounts, gradeByCode, inventedAmounts, isIn, numbersIn } from "./grade";

describe("numbersIn", () => {
  it.each([
    ["Rp 73.638.000", 73_638_000],
    ["**Rp73,6 juta**", 73_638_000],
    ["sekitar Rp 73.600.000", 73_638_000],
    ["2.112 pcs", 2112],
    ["naik 31,1%", 31.08],
    ["1,2 miliar", 1_200_000_000],
    ["turun 51 persen", -51.49 + 0.1],
  ])("%s contains %d", (text, value) => expect(isIn(value, numbersIn(text))).toBe(true));

  it.each([
    ["Rp 73,6 juta", 73_700_000],
    ["Rp 73.638.000", 73_639_000],
    ["31,1%", 31.4],
    ["2.112 pcs", 2113],
  ])("%s doesn't contain %d", (text, value) => expect(isIn(value, numbersIn(text))).toBe(false));

  it("doesn't take the m of a word for miliar", () => {
    expect(numbersIn("5 macam rasa")[0]).toMatchObject({ value: 5, money: false });
  });
});

describe("inventedAmounts", () => {
  const tools = [{ totalAmount: 10_000_000, totalQty: 200 }, { totalAmount: 16_000_000, totalQty: 300 }];
  it("accepts tool amounts, their sum, difference and average", () => {
    const answer = "Rp 10.000.000 dan Rp 16.000.000, total Rp 26 juta, selisih Rp 6.000.000, rata-rata Rp 13.000.000";
    expect(inventedAmounts(answer, tools, "")).toEqual([]);
  });
  it("accepts the difference between two groups of periods", () => {
    const four = [10, 20, 30, 45].map((n) => ({ totalAmount: n * 1_000_000 }));
    expect(inventedAmounts("(30+45) - (10+20) = Rp 45.000.000; Rp 12.345.000", four, "")).toEqual(["Rp 12.345.000"]);
  });
  it("accepts arithmetic in steps when the answer shows the amounts", () => {
    const flavors = [{ totalAmount: 60_000_000, bySize: [{ label: "a", amount: 17_250_000 }, { label: "b", amount: 14_175_000 }] }];
    expect(inventedAmounts("a Rp 17.250.000 + b Rp 14.175.000 = Rp 31.425.000 dari Rp 60.000.000, sisanya Rp 28.575.000", flavors, "")).toEqual([]);
    expect(inventedAmounts("Sisanya Rp 28.575.000", flavors, "")).toEqual(["Rp 28.575.000"]);
  });
  it("doesn't combine different flavors of different months", () => {
    const months = [{ byFlavor: [{ label: "Keju", amount: 8_313_000 }] }, { byFlavor: [{ label: "Durian", amount: 4_331_000 }] }];
    expect(inventedAmounts("Selisihnya Rp 3.982.000", months, "")).toEqual(["Rp 3.982.000"]);
  });
  it("accepts an average rounded to thousands", () => {
    expect(inventedAmounts("Rp 1.147.000 per hari, bukan Rp 1.149.000", [{ totalAmount: 17_206_000 }], "")).toEqual(["Rp 1.149.000"]);
  });
  it("reports an amount from nowhere", () => {
    expect(inventedAmounts("Sekitar Rp 47.250.000", tools, "")).toEqual(["Rp 47.250.000"]);
  });
  it("accepts an amount the user mentioned", () => {
    expect(inventedAmounts("Bukan Rp 1.000.000.000.", tools, "penjualan Rp 1.000.000.000")).toEqual([]);
  });
});

describe("gradeByCode", () => {
  const run = { answer: "Rp 10.000.000, naik", steps: [{ tool: "t", input: { year: 2026, month: 3 }, ok: true }], toolResults: [{ totalAmount: 10_000_000 }], stopReason: "end_turn", chat: "" };
  const failed = (e: Parameters<typeof gradeByCode>[0], r = run) => gradeByCode(e, r).filter((c) => !c.pass).map((c) => c.name);
  it("passes a right answer", () => expect(failed({ numbers: [10_000_000], mentions: [["naik"]], periods: ["2026-3"] })).toEqual([]));
  it("names what is wrong", () => {
    expect(failed({ numbers: [9_000_000], mentions: [["turun"]], periods: ["2026-4"] })).toEqual(["numbers", "mentions", "periods"]);
    expect(failed({}, { ...run, answer: "Rp 12.345.000", stopReason: "max_steps" })).toEqual(["finished", "grounded"]);
  });
});

describe("inventedCounts", () => {
  const month = [{ receipts: { count: 29, withShop: 20, unpaid: 1_088_000 } }];
  it("accepts counts from the tool, reports the others", () => {
    expect(inventedCounts("**29 nota**, 9 nota tanpa nama toko", month, "")).toEqual([]);
    expect(inventedCounts("ada **1 nota** belum dibayar", month, "")).toEqual(["1 nota"]);
  });
});

describe("the eval set", () => {
  it("has unique ids, and something to check in every case", () => {
    expect(new Set(cases.map((c) => c.id)).size).toBe(cases.length);
    for (const c of cases) expect(c.numbers ?? c.mentions ?? c.judge, c.id).toBeTruthy();
    for (const c of cases) for (const n of c.numbers ?? []) expect(Math.abs(n), c.id).toBeGreaterThan(0);
  });
  it("agrees with what the assistant's tool returns", async () => {
    expect(await frozenSalesSummary({ year: 2026, month: 12 })).toMatchObject({ totalAmount: sales("2026-12"), receipts: { count: receipts("2026-12"), unpaidAmount: unpaid("2026-12") } });
    expect(await frozenSalesSummary({ year: 2025, month: 1 })).toMatchObject({ found: false });
  });
});
