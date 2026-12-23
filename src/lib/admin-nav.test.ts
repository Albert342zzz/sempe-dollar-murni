import { describe, expect, it } from "vitest";
import { upHref } from "@/components/Admin/admin-nav";
import { activeTab, isTabRoot } from "@/components/Admin/MobileTabBar";

describe("phone bottom bar", () => {
  it("lights up its own tab, Nota, else Beranda", () => {
    expect(activeTab("/admin/orders")).toBe("/admin/orders");
    expect(activeTab("/admin/reports/5")).toBe("/admin/reports");
    expect(activeTab("/admin/sales")).toBe("/admin/sales");
    expect(activeTab("/admin/cashbook")).toBe("/admin");
    expect(activeTab("/admin/menu")).toBe("/admin");
  });
});

describe("phone back arrow", () => {
  it("shows only outside the bottom bar's own pages", () => {
    for (const p of ["/admin", "/admin/orders", "/admin/sales", "/admin/reports", "/admin/account"]) expect(isTabRoot(p)).toBe(true);
    for (const p of ["/admin/menu", "/admin/dashboard", "/admin/sales/toko", "/admin/cashbook", "/admin/materials/3"]) expect(isTabRoot(p)).toBe(false);
  });

  it("goes up to the page's own menu, else to Semua Menu, and from there home", () => {
    expect(upHref("/admin/materials/3")).toBe("/admin/materials");
    expect(upHref("/admin/sales/piutang/12")).toBe("/admin/sales/piutang");
    expect(upHref("/admin/sales/toko")).toBe("/admin/menu");
    expect(upHref("/admin/cashbook")).toBe("/admin/menu");
    expect(upHref("/admin/assistant")).toBe("/admin/menu");
    expect(upHref("/admin/menu")).toBe("/admin");
    expect(upHref("/admin/dashboard")).toBe("/admin");
  });
});
