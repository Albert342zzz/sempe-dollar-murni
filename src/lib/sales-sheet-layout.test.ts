import { describe, expect, it } from "vitest";
import {
  dateSerial,
  ensureTabsRequests,
  monthRows,
  summaryRows,
  SUMMARY_TAB,
  YEAR_TABS,
  type SheetReceipt,
} from "./sales-sheet-layout";
import { parseSalesRows } from "./sales-parser";

type Cell = { userEnteredValue?: Record<string, string | number> };

// What the Sheets API hands back with UNFORMATTED_VALUE: strings and numbers,
// formulas replaced by their (here: irrelevant) result.
function asValues(rows: Cell[][]): unknown[][] {
  return rows.map((row) =>
    row.map((c) => {
      const v = c.userEnteredValue;
      if (!v) return "";
      if ("formulaValue" in v) return 0;
      return v.stringValue ?? v.numberValue;
    })
  );
}

const receipts: SheetReceipt[] = [
  {
    date: "2027-01-03",
    customer: "Toko Makmur",
    lines: [
      { flavor: "Wijen", size: "230gr", qty: 10, unitPrice: 13000 },
      { flavor: "Keju", size: "FBM", qty: 2, unitPrice: 25000 },
    ],
  },
  { date: "2027-01-05", customer: "Warung Bu Sri", lines: [{ flavor: "Pisang", size: "500gr", qty: 4, unitPrice: 30000 }] },
  { date: null, customer: "Tanpa nota", lines: [{ flavor: "Cokelat", size: "230gr plastik dof", qty: 1, unitPrice: 0 }] },
];

describe("month tab", () => {
  const rows = monthRows(2027, 1, receipts, "8 Des 2026 10.00 WIB");

  it("has title, header on row 4 and a TOTAL row", () => {
    expect(rows[0][0].userEnteredValue?.stringValue).toBe("Penjualan Januari 2027");
    expect(rows[3].map((c) => c.userEnteredValue?.stringValue)).toEqual([
      "No.", "Tanggal", "Nama Toko", "Rasa", "Ukuran", "Jumlah", "Harga Satuan", "Subtotal", "Total Nota",
    ]);
    // 4 lines on rows 5-8, TOTAL on row 9
    expect(rows).toHaveLength(9);
    expect(rows[8][0].userEnteredValue?.stringValue).toBe("TOTAL");
    expect(rows[8][7].userEnteredValue?.formulaValue).toBe("=SUM(H5:H8)");
  });

  it("writes No./Tanggal/Nama Toko once per receipt and live formulas", () => {
    expect(rows[4][0].userEnteredValue?.numberValue).toBe(1);
    expect(rows[4][1].userEnteredValue?.numberValue).toBe(dateSerial("2027-01-03"));
    expect(rows[5][0].userEnteredValue).toBeUndefined();
    expect(rows[4][7].userEnteredValue?.formulaValue).toBe("=F5*G5");
    expect(rows[4][8].userEnteredValue?.formulaValue).toBe("=SUM(H5:H6)");
    expect(rows[6][0].userEnteredValue?.numberValue).toBe(2);
  });

  it("reads back into the same receipts and lines", () => {
    const parsed = parseSalesRows(asValues(rows), { year: 2027, month: 1 });
    expect(parsed.skippedRowNumbers).toEqual([]);
    expect(parsed.receipts).toEqual([
      { date: "2027-01-03", customer: "Toko Makmur" },
      { date: "2027-01-05", customer: "Warung Bu Sri" },
      // the date carries over from the row above, like the old sheet
      { date: "2027-01-05", customer: "Tanpa nota" },
    ]);
    expect(parsed.records.map(({ flavor, size, qty, unitPrice, receipt }) => [flavor, size, qty, unitPrice, receipt])).toEqual([
      ["Wijen", "230gr", 10, 13000, 0],
      ["Keju", "FBM", 2, 25000, 0],
      ["Pisang", "500gr", 4, 30000, 1],
      ["Cokelat", "230gr plastik dof", 1, 0, 2],
    ]);
    expect(parsed.aggregates.totalAmount).toBe(130000 + 50000 + 120000);
  });

  it("shows an empty note for a month without sales", () => {
    const empty = monthRows(2027, 2, [], "x");
    expect(empty).toHaveLength(5);
    expect(empty[4][0].userEnteredValue?.stringValue).toMatch(/Belum ada penjualan/);
    expect(parseSalesRows(asValues(empty)).records).toEqual([]);
  });
});

describe("long layout in the parser", () => {
  it("accepts codes typed by hand in Sheets", () => {
    const grid = [
      ["No.", "Tanggal", "Nama Toko", "Rasa", "Ukuran", "Jumlah", "Harga Satuan"],
      [1, "4", "Toko A", "kj", "DK", 3, 20000],
      ["", "", "", "w", "Kaleng", 1, 150000],
      ["TOTAL", "", "", "", "", 4, ""],
    ];
    const parsed = parseSalesRows(grid, { year: 2027, month: 3 });
    expect(parsed.receipts).toEqual([{ date: "2027-03-04", customer: "Toko A" }]);
    expect(parsed.records.map((r) => `${r.flavor} ${r.size} ${r.qty}`)).toEqual(["Keju 350gr 3", "Wijen 3kg (kaleng) 1"]);
    expect(parsed.skippedRowNumbers).toEqual([]);
  });

  it("skips a flavor row without quantity", () => {
    const grid = [
      ["Rasa", "Ukuran", "Jumlah", "Harga"],
      ["Keju", "230gr", "", 13000],
    ];
    expect(parseSalesRows(grid).skippedRowNumbers).toEqual([2]);
  });
});

describe("summary tab", () => {
  it("has 12 months, a year total and per-flavor formulas", () => {
    const rows = summaryRows(2027, ["Wijen", "Keju"]);
    expect(rows[4][0].userEnteredValue?.stringValue).toBe("Januari");
    expect(rows[4][1].userEnteredValue?.formulaValue).toBe("=COUNT('Januari'!A5:A)");
    expect(rows[15][0].userEnteredValue?.stringValue).toBe("Desember");
    expect(rows[16][0].userEnteredValue?.stringValue).toBe("TOTAL");
    expect(rows[16][3].userEnteredValue?.formulaValue).toBe("=SUM(D5:D16)");
    expect(rows[4][5].userEnteredValue?.stringValue).toBe("Wijen");
    expect(rows[4][6].userEnteredValue?.formulaValue).toContain("SUMPRODUCT(('Desember'!D5:D=F5)*'Desember'!F5:F)");
    // one-argument formulas only, so they parse in any locale
    for (const row of rows) for (const c of row) expect(c.userEnteredValue?.formulaValue ?? "").not.toContain(",");
  });

  it("keeps flavor rows beyond the twelfth month row", () => {
    const flavors = Array.from({ length: 14 }, (_, i) => `Rasa ${i + 1}`);
    const rows = summaryRows(2027, flavors);
    expect(rows[16][0].userEnteredValue?.stringValue).toBe("TOTAL");
    expect(rows[16][5].userEnteredValue?.stringValue).toBe("Rasa 13");
    expect(rows[17][5].userEnteredValue?.stringValue).toBe("Rasa 14");
  });
});

describe("ensureTabsRequests", () => {
  it("renames the blank default tab and adds the 12 months", () => {
    const { requests, ids, created } = ensureTabsRequests([{ sheetId: 0, title: "Sheet1" }]);
    expect(requests).toHaveLength(13);
    expect(requests[0]).toMatchObject({ updateSheetProperties: { properties: { sheetId: 0, title: SUMMARY_TAB } } });
    expect(ids.get(SUMMARY_TAB)).toBe(0);
    expect(ids.get("Maret")).toBe(1003);
    expect(created.size).toBe(13);
  });

  it("adds nothing when every tab exists", () => {
    const existing = YEAR_TABS.map((t, i) => ({ sheetId: 50 + i, title: t.title }));
    const { requests, ids } = ensureTabsRequests(existing);
    expect(requests).toEqual([]);
    expect(ids.get("Januari")).toBe(51);
  });

  it("leaves the owner's other tabs alone and avoids id clashes", () => {
    const { requests, ids } = ensureTabsRequests([
      { sheetId: 1001, title: "Catatan" },
      { sheetId: 7, title: "Lain" },
    ]);
    expect(requests.some((r) => "updateSheetProperties" in r)).toBe(false);
    expect(ids.get("Januari")).toBe(1101);
    expect(ids.get("Catatan")).toBe(1001);
  });
});
