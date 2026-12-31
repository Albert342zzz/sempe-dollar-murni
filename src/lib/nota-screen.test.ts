import { describe, expect, it } from "vitest";
import { nextScreen } from "@/components/Admin/NotaScreen";

describe("the phone's nota screen", () => {
  const open = { month: "2027-1", token: "111" };

  it("stays as it is when the page is refreshed without the token (after saving)", () => {
    expect(nextScreen(open, { month: "2027-1", token: "" })).toBe(open);
  });

  it("starts over on a new tap on Catat", () => {
    expect(nextScreen(open, { month: "2027-1", token: "222" }).token).toBe("222");
  });

  it("starts over in another month, without opening a new nota", () => {
    expect(nextScreen(open, { month: "2026-12", token: "" })).toEqual({ month: "2026-12", token: "" });
  });
});
