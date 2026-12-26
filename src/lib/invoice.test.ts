import { describe, expect, it } from "vitest";
import { invoiceFileName, invoiceSummary, paginate, shortDate, type InvoiceData } from "@/lib/invoice";

const base: InvoiceData = {
  code: "2026-12-003",
  date: "2026-12-15",
  customer: "Toko Melati",
  customerContact: "",
  lines: [
    { name: "Wijen", size: "350gr", qty: 10, unitPrice: 30_000, amount: 300_000 },
    { name: "Keju", size: "500gr", qty: 2, unitPrice: 50_000, amount: 100_000 },
  ],
  debt: 0,
  paidLater: 0,
  note: "",
  otherDebts: [],
  asOf: "2026-12-17",
};

describe("invoiceSummary", () => {
  it("is paid off when nothing was left unpaid", () => {
    expect(invoiceSummary(base)).toEqual({ total: 400_000, paid: 400_000, remaining: 0, paidOff: true, otherTotal: 0, owedAll: 0 });
  });

  it("subtracts debt payments made after the sale", () => {
    const s = invoiceSummary({ ...base, debt: 250_000, paidLater: 100_000 });
    expect(s).toMatchObject({ paid: 250_000, remaining: 150_000, paidOff: false });
  });

  it("adds the shop's other unpaid receipts to what it owes in total", () => {
    const s = invoiceSummary({
      ...base,
      debt: 100_000,
      otherDebts: [
        { label: "Nota 2026-11-004", date: "2026-11-20", remaining: 50_000 },
        { label: "Saldo awal piutang", date: null, remaining: 25_000 },
      ],
    });
    expect(s).toMatchObject({ remaining: 100_000, otherTotal: 75_000, owedAll: 175_000 });
  });

  it("never shows more debt than the receipt total, or a negative rest", () => {
    expect(invoiceSummary({ ...base, debt: 999_999 }).remaining).toBe(400_000);
    expect(invoiceSummary({ ...base, debt: 50_000, paidLater: 80_000 }).remaining).toBe(0);
  });
});

describe("paginate", () => {
  const many = (n: number) => Array.from({ length: n }, () => base.lines[0]);
  const debts = (n: number) => Array.from({ length: n }, (_, i) => ({ label: `Nota ${i}`, date: null, remaining: 1000 }));

  it("fits a normal order on one A4 page", () => {
    const pages = paginate({ ...base, otherDebts: debts(2), note: "Kirim Sabtu pagi" });
    expect(pages).toHaveLength(1);
    expect(pages[0]).toMatchObject({ page: 1, count: 1, first: true, last: true });
    expect(pages[0].rows.map((r) => r.no)).toEqual([1, 2]);
  });

  it("continues a long order on more pages, keeping every row once and in order", () => {
    const pages = paginate({ ...base, debt: 1, lines: many(40), otherDebts: debts(7), note: "x".repeat(200) });
    expect(pages.length).toBeGreaterThan(1);
    expect(pages.every((p) => p.count === pages.length)).toBe(true);
    expect(pages.map((p) => [p.first, p.last])).toEqual(pages.map((_, i) => [i === 0, i === pages.length - 1]));
    expect(pages.flatMap((p) => p.rows.map((r) => r.no))).toEqual(Array.from({ length: 40 }, (_, i) => i + 1));
  });

  it("moves only the closing part to a new page when the rows just fill the page", () => {
    // Find a row count where the table fits page 1 but the closing part doesn't.
    const counts = Array.from({ length: 30 }, (_, i) => i + 1);
    const n = counts.find((k) => {
      const p = paginate({ ...base, lines: many(k), otherDebts: debts(5) });
      return p.length === 2 && p[1].rows.length === 0;
    });
    expect(n).toBeDefined();
  });
});

describe("invoiceFileName", () => {
  it("makes a safe file name", () => {
    expect(invoiceFileName({ code: "2026-12-003", customer: "Toko Melati / Pak Budi's" })).toBe("Invoice-2026-12-003-Toko-Melati-Pak-Budis.png");
    expect(invoiceFileName({ code: "", customer: "" })).toBe("Invoice-nota.png");
    expect(invoiceFileName({ code: "2026-12-003", customer: "Lezat" }, 2, 3)).toBe("Invoice-2026-12-003-Lezat-hal-2.png");
  });
});

describe("shortDate", () => {
  it("writes the date in Indonesian", () => {
    expect(shortDate("2026-12-17")).toBe("17 Desember 2026");
  });
});
