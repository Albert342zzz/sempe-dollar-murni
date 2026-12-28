import { describe, expect, it } from "vitest";
import { heldRedirect } from "@/lib/features";

describe("pages of online ordering while it is off", () => {
  it("send visitors on, and leave every other page alone", () => {
    expect(heldRedirect("/cart", false)).toBe("/product");
    expect(heldRedirect("/my-orders", false)).toBe("/product");
    expect(heldRedirect("/register", false)).toBe("/product");
    expect(heldRedirect("/admin/orders", false)).toBe("/admin");
    for (const p of ["/", "/product", "/login", "/complete-profile", "/admin", "/admin/sales", "/cartoon"]) {
      expect(heldRedirect(p, false)).toBeNull();
    }
  });

  it("are open again once it is on", () => {
    expect(heldRedirect("/cart", true)).toBeNull();
    expect(heldRedirect("/admin/orders", true)).toBeNull();
  });
});
