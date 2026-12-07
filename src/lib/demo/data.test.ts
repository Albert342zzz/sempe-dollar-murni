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

  it("has 12 monthly reports ending last month", () => {
    expect(data.salesReports).toHaveLength(12);
    const last = data.salesReports.at(-1)!;
    expect([last.periodYear, last.periodMonth]).toEqual([2026, 11]);
    expect(data.salesReports[0]).toMatchObject({ periodYear: 2025, periodMonth: 12 });
    for (const r of data.salesReports) {
      expect(r.totalAmount).toBe(r.records.reduce((s, x) => s + x.amount, 0));
      expect(r.validRows).toBe(r.records.length);
    }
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
