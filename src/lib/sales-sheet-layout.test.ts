import { describe, expect, it } from "vitest";
import {
  BOOK_TABS,
  customerRows,
  dateSerial,
  debtRows,
  ensureTabsRequests,
  lineRows,
  paymentRows,
  PROTECTION_NOTE,
  receiptRows,
  summaryRows,
  TAB,
  writeTabRequests,
  type Cell,
  type YearBook,
} from "./sales-sheet-layout";
import { parseBookRows } from "./sales-book-reader";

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
const texts = (row: Cell[]) => row.map((c) => c.userEnteredValue?.stringValue ?? c.userEnteredValue?.numberValue ?? "");

const book: YearBook = {
  year: 2027,
  receipts: [
    {
      code: "2027-01-001",
      date: "2027-01-03",
      month: 1,
      customer: "Toko Makmur",
      note: "Titip, bayar minggu depan",
      debt: 80000,
      paid: 30000,
      paidOffOn: null,
      lines: [
        { flavor: "Wijen", size: "230gr", qty: 10, unitPrice: 13000 },
        { flavor: "Keju", size: "FBM", qty: 2, unitPrice: 25000 },
      ],
    },
    {
      code: "2027-01-002",
      date: "2027-01-05",
      month: 1,
      customer: "Warung Bu Sri",
      note: "",
      debt: 0,
      paid: 0,
      paidOffOn: "2027-01-05",
      lines: [{ flavor: "Pisang", size: "500gr", qty: 4, unitPrice: 30000 }],
    },
    {
      code: "2027-02-001",
      date: "2027-02-01",
      month: 2,
      customer: "Toko Makmur",
      note: "",
      debt: 0,
      paid: 0,
      paidOffOn: "2027-02-01",
      lines: [{ flavor: "Wijen", size: "230gr", qty: 1, unitPrice: 13000 }],
    },
  ],
  looseLines: [{ month: 1, flavor: "Cokelat", size: "230gr plastik dof", qty: 1, unitPrice: 0 }],
  payments: [{ date: "2027-01-20", code: "2027-01-001", customer: "Toko Makmur", amount: 30000, method: "Tunai", note: "" }],
  debts: [
    { code: "2027-01-001", date: "2027-01-03", customer: "Toko Makmur", source: "Nota", debt: 80000, paid: 30000, note: "" },
    { code: "SA-1", date: "2026-11-01", customer: "Toko Lama", source: "Saldo awal", debt: 50000, paid: 0, note: "nota lama 45" },
    { code: "SA-2", date: null, customer: "Toko Tanpa Tanggal", source: "Saldo awal", debt: 10000, paid: 0, note: "" },
  ],
  customers: [
    { name: "Toko Makmur", receipts: 2, qty: 13, amount: 193000, remaining: 50000, lastDate: "2027-02-01" },
    { name: "Warung Bu Sri", receipts: 1, qty: 4, amount: 120000, remaining: 0, lastDate: "2027-01-05" },
  ],
  openingTotal: 60000,
  flavors: ["Wijen", "Keju", "Pisang"],
  today: "2027-03-02",
  stamp: "2 Mar 2027 10.00 WIB",
};

describe("data tabs", () => {
  it("Nota: header on row 1, one complete row per receipt, piutang worked out", () => {
    const rows = receiptRows(book);
    expect(texts(rows[0])).toEqual([
      "ID Nota", "Tanggal", "Bulan", "Nama Toko", "Item (pcs)", "Total", "Piutang Awal",
      "Dibayar Saat Nota", "Cicilan", "Sisa Piutang", "Status", "Tanggal Lunas", "Keterangan",
    ]);
    expect(rows).toHaveLength(4);
    expect(texts(rows[1])).toEqual([
      "2027-01-001", dateSerial("2027-01-03"), "Januari", "Toko Makmur", 12, 180000, 80000, 100000, 30000, 50000, "Dicicil", "",
      "Titip, bayar minggu depan",
    ]);
    expect(texts(rows[2]).slice(9, 12)).toEqual([0, "Lunas", dateSerial("2027-01-05")]);
  });

  it("Rincian: every line repeats its receipt's ID, date, month and shop", () => {
    const rows = lineRows(book);
    expect(texts(rows[0])).toEqual(["ID Nota", "Tanggal", "Bulan", "Nama Toko", "Rasa", "Ukuran", "Jumlah", "Harga Satuan", "Subtotal"]);
    expect(texts(rows[2])).toEqual(["2027-01-001", dateSerial("2027-01-03"), "Januari", "Toko Makmur", "Keju", "FBM", 2, 25000, 50000]);
    // old lines without a receipt keep their month
    expect(texts(rows[5]).slice(0, 4)).toEqual(["", "", "Januari", "Tanpa nota"]);
    // no blank "same as above" cells anywhere in a receipt's rows
    for (const row of rows.slice(1, 5)) for (const i of [0, 1, 2, 3]) expect(texts(row)[i]).not.toBe("");
  });

  it("Pembayaran: one row per payment with its month", () => {
    expect(texts(paymentRows(book)[1])).toEqual([dateSerial("2027-01-20"), "Januari", "2027-01-001", "Toko Makmur", 30000, "Tunai", ""]);
  });

  it("reads back into the same receipts, lines, notes and piutang awal", () => {
    const jan = parseBookRows(asValues(lineRows(book)), asValues(receiptRows(book)), { year: 2027, month: 1 });
    expect(jan.skippedRowNumbers).toEqual([]);
    expect(jan.receipts).toEqual([
      { code: "2027-01-001", date: "2027-01-03", customer: "Toko Makmur", note: "Titip, bayar minggu depan", debt: 80000 },
      { code: "2027-01-002", date: "2027-01-05", customer: "Warung Bu Sri", note: "", debt: 0 },
    ]);
    expect(jan.records.map((r) => [r.flavor, r.size, r.qty, r.unitPrice, r.receipt])).toEqual([
      ["Wijen", "230gr", 10, 13000, 0],
      ["Keju", "FBM", 2, 25000, 0],
      ["Pisang", "500gr", 4, 30000, 1],
      ["Cokelat", "230gr plastik dof", 1, 0, undefined],
    ]);
    const feb = parseBookRows(asValues(lineRows(book)), null, { year: 2027, month: 2 });
    expect(feb.receipts).toEqual([{ code: "2027-02-001", date: "2027-02-01", customer: "Toko Makmur", note: "", debt: 0 }]);
  });

  it("imports rows typed by hand: codes, any column order, grouped by date + shop", () => {
    const grid = [
      ["Tanggal", "Nama Toko", "Bulan", "Rasa", "Jumlah", "Ukuran", "Harga Satuan"],
      ["4/3/2027", "Toko A", "Maret", "kj", 3, "DK", 20000],
      ["4/3/2027", "Toko A", "Maret", "w", 1, "Kaleng", 150000],
      ["5/3/2027", "Toko B", "Maret", "p", "", "TK", 10000],
      ["1/4/2027", "Toko C", "April", "p", 1, "TK", 10000],
    ];
    const r = parseBookRows(grid, null, { year: 2027, month: 3 });
    expect(r.receipts).toEqual([{ code: "", date: "2027-03-04", customer: "Toko A", note: "", debt: 0 }]);
    expect(r.records.map((x) => `${x.flavor} ${x.size} ${x.qty}`)).toEqual(["Keju 350gr 3", "Wijen 3kg (kaleng) 1"]);
    expect(r.skippedRowNumbers).toEqual([4]);
  });
});

describe("report tabs", () => {
  it("Piutang: oldest first, age groups, opening balances included", () => {
    const rows = debtRows(book);
    expect(rows[0][0].userEnteredValue?.stringValue).toBe("Piutang per 2 Maret 2027");
    const list = rows.slice(4, 7).map(texts);
    // no date sorts as oldest, then Nov 2026, then Jan 2027
    expect(list.map((r) => r[0])).toEqual(["SA-2", "SA-1", "2027-01-001"]);
    expect(list[1].slice(3, 9)).toEqual(["Saldo awal", 50000, 0, 50000, 121, "> 90 hari"]);
    expect(list[2].slice(6, 9)).toEqual([50000, 58, "31–60 hari"]);
    expect(texts(rows[7]).slice(4, 7)).toEqual([140000, 30000, 110000]);
  });

  it("Piutang: says so when nothing is owed", () => {
    expect(texts(debtRows({ ...book, debts: [] })[4])[0]).toMatch(/Tidak ada piutang/);
  });

  it("Toko: per shop with a total row", () => {
    const rows = customerRows(book);
    expect(texts(rows[4])).toEqual(["Toko Makmur", 2, 13, 193000, 50000, dateSerial("2027-02-01")]);
    expect(texts(rows[6]).slice(0, 5)).toEqual(["TOTAL (2 toko)", 3, 17, 313000, 50000]);
  });

  it("Ringkasan: 12 months over the data tabs, year total, opening and remaining piutang", () => {
    const rows = summaryRows(book);
    expect(texts(rows[3])).toEqual(["Bulan", "Nota", "Terjual (pcs)", "Total Penjualan", "Piutang Baru", "Kas Masuk", "", "Rasa", "Terjual (pcs)", "Total Penjualan"]);
    const f = (r: number, c: number) => rows[r][c].userEnteredValue?.formulaValue;
    expect(rows[4][0].userEnteredValue?.stringValue).toBe("Januari");
    expect(f(4, 1)).toBe("=SUMPRODUCT(('Nota'!C2:C=A5)*1)");
    expect(f(4, 3)).toBe("=SUMPRODUCT(('Rincian'!C2:C=A5)*'Rincian'!I2:I)");
    expect(f(4, 5)).toBe("=SUMPRODUCT(('Nota'!C2:C=A5)*'Nota'!H2:H)+SUMPRODUCT(('Pembayaran'!B2:B=A5)*'Pembayaran'!E2:E)");
    expect(rows[16][0].userEnteredValue?.stringValue).toBe("TOTAL");
    expect(f(16, 5)).toBe("=SUM(F5:F16)");
    expect(texts(rows[18])[3]).toBe(60000);
    expect(texts(rows[19])[3]).toBe(110000);
    expect(rows[4][7].userEnteredValue?.stringValue).toBe("Wijen");
    expect(f(4, 8)).toBe("=SUMPRODUCT(('Rincian'!E2:E=H5)*'Rincian'!G2:G)");
    // one-argument formulas only, so they parse in any locale
    for (const row of rows) for (const c of row) expect(c.userEnteredValue?.formulaValue ?? "").not.toContain(",");
  });

  it("Ringkasan: keeps flavor rows past the month block", () => {
    const flavors = Array.from({ length: 18 }, (_, i) => `Rasa ${i + 1}`);
    const rows = summaryRows({ ...book, flavors });
    expect(rows).toHaveLength(4 + 18);
    expect(rows[16][0].userEnteredValue?.stringValue).toBe("TOTAL");
    expect(rows[16][7].userEnteredValue?.stringValue).toBe("Rasa 13");
    expect(rows[21][7].userEnteredValue?.stringValue).toBe("Rasa 18");
  });
});

describe("requests", () => {
  it("data tabs get a filter, report tabs don't", () => {
    const data = writeTabRequests(7, { rows: receiptRows(book), widths: [100, 100], frozenRows: 1, filter: true });
    expect(data.at(-1)).toMatchObject({ setBasicFilter: { filter: { range: { sheetId: 7, startRowIndex: 0, endRowIndex: 4, endColumnIndex: 13 } } } });
    const report = writeTabRequests(8, { rows: debtRows(book), widths: [], frozenRows: 4, filter: false });
    expect(report.at(-1)).toEqual({ clearBasicFilter: { sheetId: 8 } });
  });

  it("sets up a brand-new file: renames the blank tab, adds the rest, protects all", () => {
    const { requests, ids } = ensureTabsRequests([{ sheetId: 0, title: "Sheet1" }]);
    expect(requests[0]).toMatchObject({ updateSheetProperties: { properties: { sheetId: 0, title: TAB.summary } } });
    expect(requests.filter((r) => "addSheet" in r)).toHaveLength(BOOK_TABS.length - 1);
    expect(ids.get(TAB.summary)).toBe(0);
    expect(ids.get(TAB.lines)).toBe(2002);
    const protections = requests.filter((r) => "addProtectedRange" in r);
    expect(protections).toHaveLength(BOOK_TABS.length);
    expect(protections[0]).toMatchObject({ addProtectedRange: { protectedRange: { description: PROTECTION_NOTE, warningOnly: true } } });
  });

  it("moves an old monthly file over: keeps Ringkasan, removes the web's month tabs only", () => {
    const { requests, ids } = ensureTabsRequests([
      { sheetId: 1000, title: "Ringkasan" },
      { sheetId: 1001, title: "Januari" },
      { sheetId: 1112, title: "Desember" },
      { sheetId: 555555, title: "Maret" }, // made by the owner, not by the web
      { sheetId: 9, title: "Catatan" },
    ]);
    const deleted = requests.filter((r) => "deleteSheet" in r).map((r) => (r as { deleteSheet: { sheetId: number } }).deleteSheet.sheetId);
    expect(deleted).toEqual([1001, 1112]);
    expect(ids.get(TAB.summary)).toBe(1000);
    expect(ids.has("Maret")).toBe(true);
    expect(requests.some((r) => "updateSheetProperties" in r)).toBe(false);
  });

  it("changes nothing on a file that is already set up", () => {
    const existing = BOOK_TABS.map((t, i) => ({ sheetId: 50 + i, title: t.title, protections: [PROTECTION_NOTE] }));
    const { requests, ids } = ensureTabsRequests(existing);
    expect(requests).toEqual([]);
    expect(ids.get(TAB.receipts)).toBe(51);
  });

  it("avoids id clashes with the owner's tabs", () => {
    const { ids } = ensureTabsRequests([
      { sheetId: 2001, title: "Lain" },
      { sheetId: 7, title: "Catatan" },
    ]);
    expect(ids.get(TAB.receipts)).toBe(2101);
  });
});
