// Archive import and display. All labels, headers and numbers here are made up.
import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { parseMonthLabel } from "@/lib/archive/labels";
import { missingMonths, numberOf, readBlock } from "@/lib/archive/blocks";
import { buildArchive, sizeLabel } from "@/lib/archive/build";
import { mergeMonthlySales, yearlyTotals } from "@/lib/archive/merge";
import { archiveMoneyView, archiveViews } from "@/lib/archive/views";
import { computeAnalytics } from "@/lib/sales-analytics";

const text = (w: string) => ({ t: "s", v: w, w });
// Excel's serial for a date (days since 30 Dec 1899).
const serial = (y: number, m: number, d: number) => (Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86_400_000;

describe("parseMonthLabel", () => {
  it.each([
    ["juli'17", 2017, 7],
    ["Sept ' 18", 2018, 9],
    ['peb"19', 2019, 2],
    ["5'agustus'16", 2016, 8],
    ["okt;2011", 2011, 10],
    ["0kt '19", 2019, 10], // a zero typed for the o
    ["November 2020", 2020, 11],
    ["3/4 des' 15", 2015, 12], // a day range in front
  ])("reads %s", (label, year, month) => {
    expect(parseMonthLabel(text(label))).toMatchObject({ year, month, how: "text" });
  });

  it("knows a label without a year", () => {
    expect(parseMonthLabel(text("maret"))).toEqual({ year: null, month: 3, how: "no-year" });
  });

  it("reads a month Excel turned into a date both ways", () => {
    // "feb 17" typed in 2019 became 17 February 2019.
    expect(parseMonthLabel({ t: "n", v: serial(2019, 2, 17) })).toMatchObject({ year: 2017, month: 2, how: "excel-date", dateYear: 2019 });
  });

  it("ignores cells that aren't months", () => {
    expect(parseMonthLabel(text("Total"))).toBeNull();
    expect(parseMonthLabel(text("12"))).toBeNull();
    expect(parseMonthLabel(undefined)).toBeNull();
  });
});

describe("numberOf", () => {
  it("reads numbers, rupiah text and dashes", () => {
    expect(numberOf({ t: "n", v: 1500 })).toBe(1500);
    expect(numberOf({ t: "s", v: "Rp 1.250.000" })).toBe(1250000);
    expect(numberOf({ t: "s", v: "2,500,000.00" })).toBe(2500000);
    expect(numberOf({ t: "s", v: "-" })).toBeNull();
    expect(numberOf(undefined)).toBeNull();
  });
});

// A made-up sheet: a header "Periode" in column B, two header rows, months in
// a mixed order, one out-of-place row, one Excel date, a check column.
function sheet() {
  const aoa: unknown[][] = [
    ["", "lain"],
    ["", "Periode", "Jual", "Biaya A", "Biaya B", "Cek", "S1", "S2"],
    ["", "", "", "", "", "", "kecil", "besar"],
    ["", "jan'18", 100, 10, 5, 15, 3, 1],
    ["", "feb'18", 110, 11, 6, 17, 4, 0],
    ["", "april'18", 130, 13, 7, 20, 5, 2], // check matches
    ["", "mar'18", 120, 12, 8, 99, 2, 2], // check doesn't match
    ["", "des'15", 50, 5, 5, 10, 1, 1], // pasted out of order, only one
    ["", "mei"], // no year: after april'18 -> 2018
    ["", "jan'18", 999, 0, 0, 0, 0, 0], // the same month again
    ["", "Periode"], // the header again: the block ends here
    ["", "jun'18", 1, 1, 1, 2],
  ];
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  // Row 9 (0-based 8): replace the label with an Excel date for "jun 18" typed in 2021.
  ws["B9"] = { t: "n", v: serial(2021, 6, 18) };
  return ws;
}

describe("readBlock", () => {
  const spec = {
    anchor: "periode",
    dataOffset: 2,
    fields: { sales: 1, "cost.bahanBaku": 2, "cost.transportasi": 3 },
    check: { offset: 4, sumOf: ["cost.bahanBaku", "cost.transportasi"] },
    sizes: { from: 5, to: 6, headerOffset: 1 },
  };

  it("finds the block by its header and reads one row per month in order", () => {
    const b = readBlock(sheet(), spec);
    expect(b.anchor).toBe("B2");
    expect(b.rows.map((r) => `${r.year}-${r.month}`)).toEqual(["2015-12", "2018-1", "2018-2", "2018-3", "2018-4", "2018-6"]);
    const jan = b.rows.find((r) => r.year === 2018 && r.month === 1)!;
    expect(jan.fields).toEqual({ sales: 999, "cost.bahanBaku": 0, "cost.transportasi": 0 }); // the later copy wins
    expect(b.rows.find((r) => r.month === 2)!.sizes).toEqual({ kecil: 4 });
  });

  it("reports what needs a look", () => {
    const problems = readBlock(sheet(), spec).issues.map((i) => `${i.label}: ${i.problem}`);
    expect(problems.some((p) => p.startsWith("des'15") && p.includes("tidak urut"))).toBe(true);
    expect(problems.some((p) => p.startsWith("jan'18") && p.includes("dobel"))).toBe(true);
    expect(problems.some((p) => p.startsWith("mar'18") && p.includes("≠ kolom total"))).toBe(true);
  });

  it("misses nothing silently: gaps are listed", () => {
    expect(missingMonths([{ year: 2018, month: 1 }, { year: 2018, month: 4 }])).toEqual(["2018-02", "2018-03"]);
  });

  it("returns nothing when the header isn't there", () => {
    expect(readBlock(sheet(), { ...spec, anchor: "tidak ada" })).toEqual({ anchor: null, rows: [], issues: [] });
  });
});

describe("buildArchive", () => {
  it("joins the blocks per month, maps sizes, and stops before the cutoff", () => {
    const b = readBlock(sheet(), {
      anchor: "periode",
      dataOffset: 2,
      fields: { sales: 1, "cost.bahanBaku": 2 },
      sizes: { from: 5, to: 6, headerOffset: 1 },
    });
    const rows = buildArchive({ books: b, sizes: b }, { sizeAliases: { kecil: "TK" }, before: { year: 2018, month: 4 } });
    expect(rows.map((r) => `${r.year}-${r.month}`)).toEqual(["2015-12", "2018-1", "2018-2", "2018-3"]);
    expect(rows[2]).toMatchObject({ sales: 110, costs: { bahanBaku: 11 }, sizeQty: { "150gr": 4 } });
  });

  it("maps size headers through aliases and the known codes", () => {
    expect(sizeLabel("DK", {})).toBe("350gr");
    expect(sizeLabel("Kecil", { kecil: "TK" })).toBe("150gr");
    expect(sizeLabel("Toples besar", {})).toBe("Toples besar");
  });
});

describe("mergeMonthlySales", () => {
  it("keeps detailed months as they are and fills only the other months from the archive", () => {
    const merged = mergeMonthlySales(
      [{ year: 2025, month: 2, amount: 500, qty: 5 }],
      [
        { year: 2025, month: 1, sales: 100, sizeQty: { a: 2 } },
        { year: 2025, month: 2, sales: 999 }, // ignored: the detail wins
        { year: 2025, month: 3 }, // no sales number: skipped
      ],
    );
    expect(merged).toEqual([
      { year: 2025, month: 1, amount: 100, qty: 2, source: "archive" },
      { year: 2025, month: 2, amount: 500, qty: 5, source: "detail" },
    ]);
    expect(yearlyTotals(merged)).toEqual([{ year: 2025, amount: 600, archiveAmount: 100, months: 2, archiveMonths: 1 }]);
  });
});

describe("archive views", () => {
  it("builds the money table with totals and the difference", () => {
    const v = archiveMoneyView(
      [
        { year: 2019, month: 1, sales: 1000, costs: { bahanBaku: 400, transportasi: 100 } },
        { year: 2019, month: 3, sales: 900 },
      ],
      Array.from({ length: 12 }, (_, i) => i + 1),
    );
    const row = (label: string) => v.rows.find((r) => r.label === label)!.values;
    expect(row("Penjualan").slice(0, 3)).toEqual([1000, null, 900]);
    expect(row("Total biaya").slice(0, 3)).toEqual([500, null, null]);
    expect(row("Selisih").slice(0, 3)).toEqual([500, null, 900]);
    expect(v.rows.map((r) => r.label)).not.toContain("Rumah"); // empty categories left out
  });

  it("leaves out tables without numbers", () => {
    expect(archiveViews([{ year: 2019, month: 1, sales: 5 }], [1]).map((v) => v.key)).toEqual(["arsip-uang"]);
  });
});

describe("computeAnalytics recent window", () => {
  const months = Array.from({ length: 36 }, (_, i) => ({
    periodYear: 2020 + Math.floor(i / 12),
    periodMonth: (i % 12) + 1,
    totalAmount: 1000 + i * 100,
    totalQty: 1,
    records: [],
  }));

  it("shows only the recent months but still counts and ranks all", () => {
    const a = computeAnalytics(months, { recent: 24 });
    expect(a.months).toHaveLength(24);
    expect(a.months[0].period).toBe("2021-01");
    expect(a.monthCount).toBe(36);
    expect(a.bestMonth?.period).toBe("2022-12");
  });

  it("is unchanged without the option", () => {
    expect(computeAnalytics(months).months).toHaveLength(36);
  });
});
