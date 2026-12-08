import { describe, expect, it } from "vitest";
import { agingLabel, checkPayment, daysBetween, debtStatus, nextReceiptSeq, paidOffOn, receiptCode, remainingDebt } from "./sales-ledger";

describe("piutang", () => {
  it("what is still owed is piutang awal minus payments", () => {
    expect(remainingDebt(100_000, [{ amount: 30_000 }, { amount: 20_000 }])).toBe(50_000);
    expect(remainingDebt(100_000, [{ amount: 100_000 }])).toBe(0);
    expect(remainingDebt(0, [])).toBe(0);
  });

  it("status follows the payments", () => {
    expect(debtStatus(0, 0)).toBe("Lunas");
    expect(debtStatus(100, 0)).toBe("Belum lunas");
    expect(debtStatus(100, 40)).toBe("Dicicil");
    expect(debtStatus(100, 100)).toBe("Lunas");
  });

  it("paid off on the day the last needed payment came in", () => {
    const pays = [
      { date: "2027-02-10", amount: 50 },
      { date: "2027-01-20", amount: 30 },
      { date: "2027-03-01", amount: 20 },
    ];
    expect(paidOffOn(100, pays, "2027-01-05")).toBe("2027-03-01");
    expect(paidOffOn(80, pays, "2027-01-05")).toBe("2027-02-10");
    expect(paidOffOn(200, pays, "2027-01-05")).toBeNull();
    expect(paidOffOn(0, [], "2027-01-05")).toBe("2027-01-05");
  });

  it("age in days and its group", () => {
    expect(daysBetween("2027-01-01", "2027-03-02")).toBe(60);
    expect(daysBetween("2027-03-02", "2027-01-01")).toBe(0);
    expect([0, 30, 31, 60, 61, 90, 91].map(agingLabel)).toEqual([
      "0–30 hari", "0–30 hari", "31–60 hari", "31–60 hari", "61–90 hari", "61–90 hari", "> 90 hari",
    ]);
  });

  it("checks a new payment", () => {
    const ok = { amount: 50, date: "2027-02-01" };
    expect(checkPayment(ok, 50, "2027-01-05", "2027-02-01")).toBeNull();
    expect(checkPayment({ ...ok, amount: 0 }, 50, null, null)).toMatch(/lebih dari 0/);
    expect(checkPayment({ ...ok, amount: 51 }, 50, null, null)).toMatch(/melebihi sisa/);
    expect(checkPayment({ ...ok, amount: 1.5 }, 50, null, null)).toMatch(/bulat/);
    expect(checkPayment({ ...ok, date: "2027-01-01" }, 50, "2027-01-05", null)).toMatch(/sebelum tanggal nota/);
    expect(checkPayment({ ...ok, date: "2027-02-02" }, 50, null, "2027-02-01")).toMatch(/hari ini/);
    expect(checkPayment({ ...ok, date: "kemarin" }, 50, null, null)).toMatch(/tidak valid/);
  });
});

describe("ID Nota", () => {
  it("year-month-sequence, next one after the highest used", () => {
    expect(receiptCode(2027, 1, 3)).toBe("2027-01-003");
    expect(nextReceiptSeq([], 2027, 1)).toBe(1);
    expect(nextReceiptSeq(["2027-01-001", "2027-01-007", "2027-02-009", "", "x"], 2027, 1)).toBe(8);
  });
});
