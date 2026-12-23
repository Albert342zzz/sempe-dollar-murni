import { describe, expect, it } from "vitest";
import { upHref } from "@/components/Admin/admin-nav";
import { isTabRoot } from "@/components/Admin/MobileTabBar";

describe("phone back arrow", () => {
  it("shows only outside the bottom bar's own pages", () => {
    for (const p of ["/admin", "/admin/attendance", "/admin/sales", "/admin/sales/piutang", "/admin/menu"]) expect(isTabRoot(p)).toBe(true);
    for (const p of ["/admin/sales/toko", "/admin/cashbook", "/admin/materials/3"]) expect(isTabRoot(p)).toBe(false);
  });

  it("goes up to the page's own menu, else to the Menu page", () => {
    expect(upHref("/admin/materials/3")).toBe("/admin/materials");
    expect(upHref("/admin/sales/piutang/12")).toBe("/admin/sales/piutang");
    expect(upHref("/admin/sales/toko")).toBe("/admin/menu");
    expect(upHref("/admin/cashbook")).toBe("/admin/menu");
    expect(upHref("/admin/assistant")).toBe("/admin/menu");
  });
});
