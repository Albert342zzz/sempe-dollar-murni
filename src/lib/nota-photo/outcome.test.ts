import { describe, expect, it } from "vitest";
import { copyDraft, parseOutcome, photoOutcome } from "./outcome";

const draft = {
  date: "2026-12-12",
  customer: "Toko Contoh A",
  items: { "keju|350gr": { qty: "10", price: "22000", touched: false }, "wijen|500gr": { qty: "5", price: "30000", touched: false } },
  payMode: "LUNAS" as const,
  paidText: "",
};
const notes = { paperTotal: 370_000, warnings: [], rowWarnings: {} };
const read = copyDraft({ ...draft, ...notes });

describe("photoOutcome", () => {
  it("sees nothing to report when the draft is saved as it was", () => {
    expect(photoOutcome(read, { ...draft, customer: " toko contoh  a" })).toEqual({ lines: 2, linesKept: 2, changed: [], unmarked: [] });
  });
  it("reports a corrected flavor nobody was warned about", () => {
    const items = { "cokelat|350gr": draft.items["keju|350gr"], "wijen|500gr": draft.items["wijen|500gr"] };
    expect(photoOutcome(read, { ...draft, items })).toEqual({ lines: 3, linesKept: 1, changed: ["items"], unmarked: ["items"] });
  });
  it("doesn't call it unmarked when that row had a note", () => {
    const marked = copyDraft({ ...draft, ...notes, rowWarnings: { "keju|350gr": "Cek" } });
    const items = { ...draft.items, "keju|350gr": { qty: "7", price: "22000", touched: false } };
    expect(photoOutcome(marked, { ...draft, items })).toMatchObject({ changed: ["items"], unmarked: [] });
    const other = { ...draft.items, "wijen|500gr": { qty: "6", price: "30000", touched: false } };
    expect(photoOutcome(marked, { ...draft, items: other }).unmarked).toEqual(["items"]);
  });
  it("counts a product taken off as changed", () => {
    expect(photoOutcome(read, { ...draft, items: { "keju|350gr": draft.items["keju|350gr"] } })).toMatchObject({ lines: 2, linesKept: 1 });
  });
  it("compares the date and the payment", () => {
    expect(photoOutcome(read, { ...draft, date: "2026-12-13", payMode: "SEBAGIAN", paidText: "100000" }).changed).toEqual(["date", "payment"]);
  });
  it("holds no names or amounts", () => {
    expect(JSON.stringify(photoOutcome(read, { ...draft, customer: "Toko Lain" }))).not.toMatch(/Toko|22000/);
  });
});

describe("parseOutcome", () => {
  it("keeps known fields only", () => {
    expect(parseOutcome({ lines: 2, linesKept: 1, changed: ["items", "x"], unmarked: [], shop: "A" })).toEqual({ lines: 2, linesKept: 1, changed: ["items"], unmarked: [] });
  });
  it("refuses anything else", () => {
    for (const bad of [null, undefined, "x", {}, { lines: 1, linesKept: 2, changed: [], unmarked: [] }, { lines: -1, linesKept: 0, changed: [], unmarked: [] }, { lines: 1, linesKept: 1, changed: "items", unmarked: [] }]) {
      expect(parseOutcome(bad)).toBeNull();
    }
  });
});
