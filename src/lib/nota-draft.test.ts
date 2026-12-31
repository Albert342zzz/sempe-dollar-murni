import { describe, expect, it } from "vitest";
import { parseDraft } from "@/lib/nota-draft";

const NOW = Date.parse("2027-01-10T10:00:00Z");
const draft = {
  savedAt: NOW - 60_000,
  date: "2027-01-10",
  customer: "Toko A",
  items: { "wijen|250gr": { qty: "3", price: "15000", touched: true }, "keju|250gr": { qty: "", price: "20000", touched: false } },
  payMode: "SEBAGIAN",
  paidText: "10000",
  note: "titip",
};
const parse = (d: unknown, now = NOW) => parseDraft(JSON.stringify(d), now, ["wijen", "keju"], ["250gr"]);

describe("parseDraft", () => {
  it("gives the nota back, without products that have no quantity", () => {
    expect(parse(draft)).toEqual({ ...draft, items: { "wijen|250gr": draft.items["wijen|250gr"] } });
  });
  it("keeps the notes of a photo, and drops broken ones", () => {
    const photo = { paperTotal: 45_000, warnings: [{ about: "date", text: "Cek tanggal" }], rowWarnings: { "wijen|250gr": "Cek jumlah" } };
    expect(parse({ ...draft, photo })?.photo).toEqual(photo);
    expect(parse({ ...draft, photo: { ...photo, warnings: [{ about: "x" }, 3] } })?.photo?.warnings).toEqual([]);
    expect(parse({ ...draft, photo: "x" })).not.toHaveProperty("photo");
  });
  it("keeps the key of its first save, so trying again after a reload doesn't save twice", () => {
    const requestKey = "0b7c1f7e-58a5-4c1c-9d0b-3a1f5d3f9a10";
    expect(parse({ ...draft, requestKey })?.requestKey).toBe(requestKey);
    expect(parse({ ...draft, requestKey: "x" })).not.toHaveProperty("requestKey");
  });
  it("forgets it after three days", () => {
    expect(parse(draft, NOW + 2 * 86_400_000)).not.toBeNull();
    expect(parse(draft, NOW + 4 * 86_400_000)).toBeNull();
  });
  it("leaves out products no longer sold, and offers nothing when none are left", () => {
    expect(parse({ ...draft, items: { "stroberi|250gr": { qty: "1", price: "1", touched: false } } })).toBeNull();
  });
  it("ignores nothing, broken text and unknown shapes", () => {
    expect(parseDraft(null, NOW, [], [])).toBeNull();
    expect(parseDraft("{oops", NOW, [], [])).toBeNull();
    expect(parse({ hello: 1 })).toBeNull();
    expect(parse({ ...draft, payMode: "??" })?.payMode).toBe("LUNAS");
  });
});
