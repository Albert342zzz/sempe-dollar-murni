import { afterEach, describe, expect, it, vi } from "vitest";
import { columnKind, toJson, toValue } from "./backup/mysql";
import { mysqlOptions } from "./database-adapter";
import { anyCase, databaseProvider, undatedLast } from "./database-provider";
import { dayNumber, dayOrMonthStart } from "./sales-month";

afterEach(() => vi.unstubAllEnvs());

describe("which database", () => {
  it("is PostgreSQL unless the address says MySQL", () => {
    expect(databaseProvider("postgresql://u:p@host/db")).toBe("postgresql");
    expect(databaseProvider("mysql://u:p@host/db")).toBe("mysql");
    expect(databaseProvider("")).toBe("postgresql");
  });

  it("reads the MySQL address, also with special characters in the password", () => {
    expect(mysqlOptions("mysql://u1_app:p%40ss%2Fw@db.example.com/u1_sempe?connection_limit=3")).toMatchObject({
      host: "db.example.com", port: 3306, user: "u1_app", password: "p@ss/w", database: "u1_sempe", connectionLimit: 3, ssl: false,
    });
    expect(mysqlOptions("mysql://u:p@db.example.com/db?ssl=true").ssl).toBe(true);
  });

  it("ignores case in the way of each database", () => {
    vi.stubEnv("DATABASE_URL", "postgresql://u:p@host/db");
    expect(anyCase("Gula")).toEqual({ equals: "Gula", mode: "insensitive" });
    vi.stubEnv("DATABASE_URL", "mysql://u:p@host/db");
    expect(anyCase("Gula")).toEqual({ equals: "Gula" });
  });
});

describe("dates", () => {
  it("puts rows without a date last and keeps the order", () => {
    const day = new Date("2027-01-02T00:00:00Z");
    expect(undatedLast([{ id: 1, date: null }, { id: 2, date: day }, { id: 3, date: null }, { id: 4, date: day }]).map((r) => r.id)).toEqual([2, 4, 1, 3]);
  });

  it("counts a receipt without a date on the 1st of its month", () => {
    expect(dayNumber("2027-01-31")).toBe(20270131);
    expect(dayOrMonthStart({ date: null, year: 2027, month: 3 })).toBe("2027-03-01");
    expect(dayOrMonthStart({ date: new Date("2027-03-09T00:00:00Z"), year: 2027, month: 3 })).toBe("2027-03-09");
  });
});

describe("a MySQL backup", () => {
  it("knows the kinds of columns", () => {
    expect(columnKind("tinyint", "tinyint(1)", false)).toBe("boolean");
    expect(columnKind("decimal", "decimal(14,3)", false)).toBe("number");
    expect(columnKind("longtext", "longtext", true)).toBe("json"); // MariaDB
    expect(columnKind("longblob", "longblob", false)).toBe("bytes");
    expect(columnKind("date", "date", false)).toBe("text");
    expect(columnKind("enum", "enum('A')", false)).toBe("text");
  });

  it("writes and reads every kind of value", () => {
    expect(toJson("number", "12345678901.125")).toBe("12345678901.125");
    expect(toJson("boolean", "1")).toBe("true");
    expect(toJson("text", 'a "b"\n')).toBe('"a \\"b\\"\\n"');
    expect(toJson("json", null)).toBe("null");
    expect(JSON.parse(toJson("bytes", "00FF"))).toBe("\\x00ff");
    expect(toValue("bytes", "\\x00ff")).toEqual(new Uint8Array([0, 255]));
    expect(toValue("datetime", "2027-01-02T03:04:05.678")).toBe("2027-01-02 03:04:05.678");
    expect(toValue("json", [{ a: 1 }])).toBe('[{"a":1}]');
    expect(toValue("number", undefined)).toBeNull();
  });
});
