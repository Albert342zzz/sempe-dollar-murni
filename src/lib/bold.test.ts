import { describe, expect, it } from "vitest";
import { boldParts } from "./bold";

describe("boldParts", () => {
  it("splits bold words from the rest", () => {
    expect(boldParts("Coba **Keju** atau **Wijen**.")).toEqual([
      { text: "Coba ", bold: false },
      { text: "Keju", bold: true },
      { text: " atau ", bold: false },
      { text: "Wijen", bold: true },
      { text: ".", bold: false },
    ]);
  });
  it("hides a mark whose partner hasn't arrived yet", () => {
    expect(boldParts("Coba **Kej")).toEqual([{ text: "Coba Kej", bold: false }]);
  });
  it("leaves plain text, line breaks and single stars alone", () => {
    expect(boldParts("5 * 2\nya")).toEqual([{ text: "5 * 2\nya", bold: false }]);
    expect(boldParts("")).toEqual([]);
  });
});
