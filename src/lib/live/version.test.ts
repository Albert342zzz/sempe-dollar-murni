import { describe, expect, it } from "vitest";
import { isVisibleWrite } from "./version";

describe("what other admins are told about", () => {
  it("is every write that changed something", () => {
    expect(isVisibleWrite("SalesReceipt", "create", { id: 1 })).toBe(true);
    expect(isVisibleWrite("Expense", "deleteMany", { count: 2 })).toBe(true);
    expect(isVisibleWrite("Expense", "deleteMany", { count: 0 })).toBe(false);
    expect(isVisibleWrite(undefined, "$executeRaw", 3)).toBe(true);
    expect(isVisibleWrite(undefined, "$executeRaw", 0)).toBe(false);
  });
  it("is not a read, nor the website's own bookkeeping", () => {
    expect(isVisibleWrite("SalesReceipt", "findMany", [])).toBe(false);
    expect(isVisibleWrite(undefined, "$queryRaw", [])).toBe(false);
    expect(isVisibleWrite("SiteEvent", "create", { id: 1 })).toBe(false);
    expect(isVisibleWrite("DataVersion", "upsert", { id: 1 })).toBe(false);
  });
});
