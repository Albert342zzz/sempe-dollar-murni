import { describe, expect, it } from "vitest";
import { endLine, headerLine, parentsFirst, parseBackup, rowLine } from "./format";

const header = headerLine({ createdAt: "2027-01-01T00:00:00.000Z", migration: "m1", tables: ["A", "B"] });

describe("parentsFirst", () => {
  it("puts parents before their children, also through several levels", () => {
    const order = parentsFirst(["Payment", "Receipt", "Shop", "Faq"], [
      { child: "Payment", parent: "Receipt" },
      { child: "Receipt", parent: "Shop" },
      { child: "Shop", parent: "Shop" }, // refers to itself: allowed
    ]);
    expect(order.indexOf("Shop")).toBeLessThan(order.indexOf("Receipt"));
    expect(order.indexOf("Receipt")).toBeLessThan(order.indexOf("Payment"));
    expect(order).toHaveLength(4);
  });

  it("refuses a circle", () => {
    expect(() => parentsFirst(["A", "B"], [{ child: "A", parent: "B" }, { child: "B", parent: "A" }])).toThrow("circle");
  });
});

describe("parseBackup", () => {
  it("gives back each table's rows untouched", () => {
    const row = '{"id":1,"qty":12345678901234567.123,"note":"a \\"b\\" {c}\\nd"}';
    const b = parseBackup(header + rowLine("A", row) + endLine(1));
    expect(b.rows.get("A")).toEqual([row]);
    expect(b.rows.get("B")).toEqual([]);
    expect(b.total).toBe(1);
  });

  it("refuses a file that was cut off", () => {
    expect(() => parseBackup(header + rowLine("A", "{}"))).toThrow("incomplete");
    expect(() => parseBackup(header + rowLine("A", "{}") + endLine(2))).toThrow("incomplete");
    expect(() => parseBackup(header)).toThrow("incomplete");
  });

  it("refuses another file", () => {
    expect(() => parseBackup('{"hello":1}\n')).toThrow("not a backup");
  });
});
