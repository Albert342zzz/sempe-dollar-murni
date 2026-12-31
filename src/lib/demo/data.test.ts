import { describe, it, expect } from "vitest";
import { buildDemoData } from "./data";
import { materialStatus, replayMovements } from "@/lib/materials";
import { convertQty } from "@/lib/hpp";
import { flavors, sizes } from "@/lib/flavors";

const NOW = new Date("2026-12-07T03:00:00Z");

describe("buildDemoData", () => {
  const data = buildDemoData(NOW);

  it("is deterministic for the same day", () => {
    expect(buildDemoData(NOW)).toEqual(data);
  });

  it("has 12 full months ending last month, plus the month in progress", () => {
    expect(data.salesReports).toHaveLength(13);
    const full = data.salesReports.slice(0, 12);
    expect([full.at(-1)!.periodYear, full.at(-1)!.periodMonth]).toEqual([2026, 11]);
    expect(full[0]).toMatchObject({ periodYear: 2025, periodMonth: 12 });
    for (const r of data.salesReports) {
      expect(r.totalAmount).toBe(r.records.reduce((s, x) => s + x.amount, 0));
      expect(r.validRows).toBe(r.records.length);
    }
  });

  it("enters the current month nota by nota, only for days before today", () => {
    const current = data.salesReports.at(-1)!;
    expect([current.periodYear, current.periodMonth]).toEqual([2026, 12]);
    const days = new Set(current.receipts.map((r) => r.date));
    expect([...days].sort()).toEqual(["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06"]);
    // every line belongs to a receipt and every receipt has at least one line
    const used = new Set(current.records.map((r) => r.receipt));
    expect(current.records.every((r) => r.receipt !== undefined)).toBe(true);
    expect(used.size).toBe(current.receipts.length);
    for (const r of current.receipts) expect(r.customer).toMatch(/Contoh/);
  });

  it("skips the in-progress month on the 1st", () => {
    const reports = buildDemoData(new Date("2026-12-01T03:00:00Z")).salesReports;
    expect(reports).toHaveLength(12);
  });

  it("never lets a material's stock go negative", () => {
    for (const m of data.materials) {
      const state = replayMovements(m.movements.map((mv, i) => ({ ...mv, id: i + 1 })));
      expect(state.negativeOn, m.name).toBeNull();
    }
  });

  it("shows a mix of stock statuses", () => {
    const statuses = new Set(
      data.materials.map((m) => {
        const { stock } = replayMovements(m.movements.map((mv, i) => ({ ...mv, id: i + 1 })));
        return materialStatus(stock, m.minStock);
      })
    );
    expect(statuses).toEqual(new Set(["AMAN", "MENIPIS", "HABIS"]));
  });

  it("only references known materials, flavors and sizes with convertible units", () => {
    const units = new Map(data.materials.map((m) => [m.name, m.unit]));
    expect(data.recipes.map((r) => r.flavorId).sort()).toEqual(flavors.map((f) => f.id).sort());
    for (const item of [...data.recipes.flatMap((r) => r.items), ...data.packaging]) {
      const unit = units.get(item.material);
      expect(unit, item.material).toBeDefined();
      expect(convertQty(item.qty, item.unit, unit!), item.material).not.toBeNull();
    }
    for (const p of data.packaging) expect(sizes).toContain(p.sizeLabel);
  });

  it("orders add up and use fake contact details only", () => {
    for (const o of data.orders) {
      expect(o.total).toBe(o.items.reduce((s, it) => s + it.qty * it.price, 0));
      expect(o.items.length).toBeGreaterThan(0);
      expect(o.phone).toMatch(/^0812000/);
    }
    for (const u of data.users) expect(u.email).toMatch(/@example\.com$/);
  });
});
