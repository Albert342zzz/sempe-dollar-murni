import { describe, it, expect } from "vitest";
import * as XLSX from "xlsx";
import { parseSalesWorkbook, parseSaleDate, pickSheet, aggregate, type ParsedRecord } from "./sales-parser";

// Build an .xlsx in memory from a 2D array and return it as an ArrayBuffer,
// mirroring the owner's wide/matrix layout:
//   row 0 → labels ("Rasa", "Harga Satuan", "Quantity" …)
//   row 1 → size codes, one per column (the detected size-header row)
//   row 2+ → data (one flavor + a qty under one size column)
function workbook(rows: unknown[][]): ArrayBuffer {
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, sheet, "Sheet1");
  const out = XLSX.write(wb, { type: "array", bookType: "xlsx" });
  // Depending on the build, `out` may be a Uint8Array or a plain number[];
  // normalize to a standalone ArrayBuffer either way.
  return new Uint8Array(out).buffer;
}

const HEADER = [
  ["Rasa", "Harga Satuan", "Quantity", "", ""],
  ["", "", "TK", "DK", "Kaleng"],
];

describe("parseSalesWorkbook", () => {
  it("refuses a sheet where most rows aren't sales, but allows a few odd rows", () => {
    const odd = (n: number) => Array.from({ length: n }, () => ["stok", "", "", "", ""]);
    const sale = ["kj", 10000, 3, 0, 0];
    expect(() => parseSalesWorkbook(workbook([...HEADER, sale, ...odd(40)]))).toThrow("bukan laporan penjualan");
    expect(parseSalesWorkbook(workbook([...HEADER, sale, ...odd(5)])).records).toHaveLength(1);
    const many = Array.from({ length: 30 }, () => sale);
    expect(parseSalesWorkbook(workbook([...HEADER, ...many, ...odd(25)])).records).toHaveLength(30);
  });

  it("parses valid sales rows and recalculates amounts from price × qty", () => {
    const buf = workbook([
      ...HEADER,
      ["kj", 10000, 3, 0, 0], // Keju 150gr × 3 = 30000
      ["w", 5000, 0, 2, 0], //  Wijen 350gr × 2 = 10000
    ]);
    const { records, aggregates } = parseSalesWorkbook(buf);

    expect(records).toHaveLength(2);
    expect(aggregates.validRows).toBe(2);
    expect(aggregates.totalQty).toBe(5);
    expect(aggregates.totalAmount).toBe(40000);

    const keju = records.find((r) => r.flavor === "Keju")!;
    expect(keju.size).toBe("150gr");
    expect(keju.amount).toBe(30000);
  });

  it("maps flavor and size codes to human-readable labels", () => {
    const { records } = parseSalesWorkbook(
      workbook([...HEADER, ["kj", 10000, 0, 0, 1]])
    );
    expect(records[0].flavor).toBe("Keju");
    expect(records[0].size).toBe("3kg (kaleng)");
  });

  it("skips a TOTAL row (size quantities but no flavor) and records its row number", () => {
    const buf = workbook([
      ...HEADER,
      ["kj", 10000, 1, 0, 0], // valid (Excel row 3)
      ["", "", 1, 0, 0], //     TOTAL row  (Excel row 4) → skipped
    ]);
    const { records, aggregates, skippedRowNumbers } = parseSalesWorkbook(buf);
    expect(records).toHaveLength(1);
    expect(aggregates.skippedRows).toBe(1);
    expect(skippedRowNumbers).toEqual([4]);
  });

  it("skips a flavor row that has no size quantity (incomplete)", () => {
    const buf = workbook([
      ...HEADER,
      ["kj", 10000, 2, 0, 0], // valid   (Excel row 3)
      ["d", 8000, 0, 0, 0], //   no qty  (Excel row 4) → skipped
    ]);
    const { records, skippedRowNumbers } = parseSalesWorkbook(buf);
    expect(records).toHaveLength(1);
    expect(skippedRowNumbers).toEqual([4]);
  });

  it("emits one record per filled size column on the same row", () => {
    const { records } = parseSalesWorkbook(
      workbook([...HEADER, ["kj", 10000, 1, 2, 0]])
    );
    expect(records).toHaveLength(2);
    expect(records.map((r) => r.size).sort()).toEqual(["150gr", "350gr"]);
  });

  it("throws a helpful error when the layout is unrecognizable", () => {
    const buf = workbook([
      ["Nama", "Alamat", "Telepon"],
      ["Budi", "Temanggung", "0812"],
    ]);
    expect(() => parseSalesWorkbook(buf)).toThrow();
  });
});

describe("aggregate", () => {
  const records: ParsedRecord[] = [
    { flavor: "Keju", size: "350gr", qty: 2, unitPrice: 100, amount: 200 },
    { flavor: "Keju", size: "150gr", qty: 1, unitPrice: 100, amount: 100 },
    { flavor: "Wijen", size: "350gr", qty: 5, unitPrice: 100, amount: 500 },
  ];

  it("totals quantity and amount across all records", () => {
    const a = aggregate(records, 0);
    expect(a.totalQty).toBe(8);
    expect(a.totalAmount).toBe(800);
    expect(a.validRows).toBe(3);
  });

  it("groups by flavor, size and product, sorted by amount desc", () => {
    const a = aggregate(records, 0);
    expect(a.byFlavor.map((b) => b.label)).toEqual(["Wijen", "Keju"]);
    expect(a.byFlavor[0].amount).toBe(500);

    const size350 = a.bySize.find((b) => b.label === "350gr")!;
    expect(size350.amount).toBe(700); // 200 + 500
    expect(size350.qty).toBe(7);

    // Flavor and size stay in separate fields (not merged into one label).
    const keju350 = a.byProduct.find(
      (p) => p.flavor === "Keju" && p.size === "350gr"
    )!;
    expect(keju350).toBeDefined();
    expect(keju350.qty).toBe(2);
    expect(keju350.amount).toBe(200);
  });

  it("passes through the skipped-row count", () => {
    expect(aggregate(records, 4).skippedRows).toBe(4);
  });
});

describe("receipts (nota)", () => {
  // Mirrors the owner's Google Sheet: title in row 2, table starting at
  // column AS (index 44), one receipt = No. + Tanggal + Nama Toko, then lines.
  const pad = (cells: unknown[]) => [...Array(44).fill(null), ...cells];
  const SHEET = [
    [],
    pad(["RINCIAN PENJUALAN BULAN DESEMBER' 2026"]),
    [],
    pad(["No.", "Tanggal", "Nama Toko", "Rasa", "Harga Satuan", "Quantity", null, null, null, null, null, null, null, null, null, "Jumlah", "Total"]),
    pad([null, null, null, null, null, "Kaleng", "Dus", "1/2", "KP", "DK", "DS", "plastik dof 230", "TB", "TK", "FBM"]),
    pad([]),
    pad([1, 1, "toko melati", "Wijen", 100000, null, 20, null, null, null, null, null, null, null, null, 2000000, 2000000]),
    pad([null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, 0]),
    pad([2, 4, "kios mawar", "Wijen", 10000, null, null, null, 4, null, null, null, null, null, null, 40000]),
    pad([null, null, null, "Pisang", 11000, null, null, null, 3, null, null, null, null, null, null, 33000]),
    pad([null, null, null, "Cocopandan", 11000, null, null, null, 3, null, null, null, null, null, null, 33000]),
    pad([null, null, null, "Cokelat", 11000, null, null, null, 3, null, null, null, null, null, null, 33000, 139000]),
    pad([3, 7, "warung anggrek", "Wijen", 100000, 5, null, null, null, null, null, null, null, null, null, 500000, 500000]),
    pad([4, 9, "toko baru", "Keju", 12000, null, null, null, null, null, null, 4, null, null, 1, 60000, 60000]),
  ];

  const result = parseSalesWorkbook(workbook(SHEET), { year: 2026, month: 12 });

  it("groups lines into receipts with date and shop name", () => {
    expect(result.receipts).toEqual([
      { date: "2026-12-01", customer: "toko melati" },
      { date: "2026-12-04", customer: "kios mawar" },
      { date: "2026-12-07", customer: "warung anggrek" },
      { date: "2026-12-09", customer: "toko baru" },
    ]);
    expect(result.records.map((r) => r.receipt)).toEqual([0, 1, 1, 1, 1, 2, 3, 3]);
  });

  it("reads sizes, prices and totals like the sheet (Jumlah/Total ignored)", () => {
    expect(result.records[0]).toMatchObject({ flavor: "Wijen", size: "3kg (karton)", qty: 20, amount: 2_000_000 });
    expect(result.records[2]).toMatchObject({ flavor: "Pisang", size: "230gr", qty: 3, unitPrice: 11000 });
    expect(result.records.slice(-2).map((r) => r.size)).toEqual(["230gr plastik dof", "FBM"]);
    expect(result.aggregates.totalAmount).toBe(2_000_000 + 139_000 + 500_000 + 60_000);
    expect(result.skippedRowNumbers).toEqual([]);
  });

  it("without No./date/shop columns there are no receipts", () => {
    const plain = parseSalesWorkbook(workbook([...HEADER, ["kj", 10000, 1, 0, 0]]));
    expect(plain.receipts).toEqual([]);
    expect(plain.records[0].receipt).toBeUndefined();
  });

  it("starts a receipt at each date when there is no No. column", () => {
    const r = parseSalesWorkbook(
      workbook([
        ["Tanggal", "Rasa", "Harga Satuan", "Quantity", ""],
        ["", "", "", "TK", "DK"],
        ["5/12/2026", "kj", 10000, 1, 0],
        ["", "w", 22000, 0, 2],
        ["6/12/2026", "p", 10000, 3, 0],
      ])
    );
    expect(r.receipts.map((x) => x.date)).toEqual(["2026-12-05", "2026-12-06"]);
    expect(r.records.map((x) => x.receipt)).toEqual([0, 0, 1]);
  });

  it("reads Keterangan and Piutang per receipt (matrix layout)", () => {
    const r = parseSalesWorkbook(
      workbook([
        ["No.", "Tanggal", "Nama Toko", "Rasa", "Harga Satuan", "Quantity", "", "Jumlah", "Total", "Keterangan", "Piutang"],
        ["", "", "", "", "", "TK", "DK"],
        [1, 3, "toko a", "kj", 10000, 2, 0, 20000, "", "titip", 15000],
        ["", "", "", "w", 20000, 0, 1, 20000, 40000, "", 5000],
        [2, 5, "toko b", "p", 10000, 1, 0, 10000, 10000, "", ""],
      ]),
      { year: 2026, month: 12 }
    );
    expect(r.receipts).toEqual([
      { date: "2026-12-03", customer: "toko a", note: "titip", debt: 20000 },
      { date: "2026-12-05", customer: "toko b", note: "", debt: 0 },
    ]);
  });
});

describe("Keterangan/Piutang in the long layout", () => {
  it("reads them per receipt; sheets without them leave them out", () => {
    const grid = [
      ["No.", "Tanggal", "Nama Toko", "Rasa", "Ukuran", "Jumlah", "Harga Satuan", "Catatan", "Belum dibayar"],
      [1, "4", "Toko A", "kj", "DK", 3, 20000, "lunas sebagian", 30000],
      ["", "", "", "w", "TK", 1, 10000, "", ""],
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(grid), "Maret");
    const buf = new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx" })).buffer;
    const r = parseSalesWorkbook(buf, { year: 2027, month: 3 });
    expect(r.receipts).toEqual([{ date: "2027-03-04", customer: "Toko A", note: "lunas sebagian", debt: 30000 }]);
    expect(r.records).toHaveLength(2);
  });
});

describe("pickSheet", () => {
  const tabs = ["jan26", "nov26", "des26", "Andre", "Iuran mak"];
  it("finds the month tab by short name", () => {
    expect(pickSheet(tabs, { year: 2026, month: 12 })).toBe("des26");
    expect(pickSheet(["Desember 2026", "x"], { year: 2026, month: 12 })).toBe("Desember 2026");
    expect(pickSheet(["Agt 26", "x"], { year: 2026, month: 8 })).toBe("Agt 26");
  });
  it("uses a single tab as is, but refuses to guess between several", () => {
    expect(pickSheet(["Sheet1"], { year: 2026, month: 3 })).toBe("Sheet1");
    expect(() => pickSheet(tabs, { year: 2027, month: 1 })).toThrow(/jan27/);
  });
});

describe("parseSaleDate", () => {
  it.each([
    ["5/12/2026", "2026-12-05"],
    ["05-12-26", "2026-12-05"],
    ["2026-12-05", "2026-12-05"],
    ["5 Des 2026", "2026-12-05"],
    ["5 desember", "2026-12-05"],
    ["31/2/2026", null],
    ["kemarin", null],
  ])("%s → %s", (input, expected) => {
    expect(parseSaleDate(input, { year: 2026, month: 12 })).toBe(expected);
  });

  it("reads real Excel dates", () => {
    expect(parseSaleDate(new Date(2026, 11, 5))).toBe("2026-12-05");
  });
});
