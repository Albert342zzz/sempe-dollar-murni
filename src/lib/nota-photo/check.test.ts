import { describe, expect, it } from "vitest";
import { draftFromPhoto, matchShop, namedIn, photoDate, similarShops, type PhotoCatalog } from "./check";
import type { NotaReading, ReadLine } from "./reading";

const line = (l: Partial<ReadLine>): ReadLine => ({ written: "baris", flavor: "Keju", size: "350gr", qty: 10, unitPrice: 22_000, amount: 220_000, ...l });
const reading = (r: Partial<NotaReading>): NotaReading => ({ isNota: true, day: 12, month: 12, year: 2026, shop: "Toko Contoh A", lines: [line({})], total: 220_000, payment: "LUNAS", paid: null, ...r });
const catalog: PhotoCatalog = {
  flavors: [{ id: "f1", name: "Keju" }, { id: "f2", name: "Wijen" }],
  sizes: ["350gr", "500gr"],
  customers: ["Toko Contoh A", "Toko Lain"],
  priceOf: (_f, size) => (size === "350gr" ? 22_000 : 30_000),
  today: "2026-12-15",
};
const draft = (r: Partial<NotaReading>) => draftFromPhoto(reading(r), catalog);
const about = (d: ReturnType<typeof draft>) => d.warnings.map((w) => w.about);

describe("draftFromPhoto", () => {
  it("fills the draft without warnings when everything on the paper agrees", () => {
    expect(draft({})).toEqual({
      date: "2026-12-12", customer: "Toko Contoh A", payMode: "LUNAS", paidText: "", paperTotal: 220_000, warnings: [], rowWarnings: {},
      items: { "f1|350gr": { qty: "10", price: "22000", touched: false } },
    });
  });
  it("marks a line whose amount doesn't fit, and the total", () => {
    const d = draft({ lines: [line({ qty: 7, amount: 145_000 })], total: 145_000 });
    expect(d.rowWarnings["f1|350gr"]).toContain("seharusnya Rp 154.000");
    expect(about(d)).toEqual(["items"]);
  });
  it("catches a misread quantity through the amount", () => {
    expect(draft({ lines: [line({ qty: 16 })] }).rowWarnings["f1|350gr"]).toContain("seharusnya");
  });
  it("catches a misread size through the price list", () => {
    const d = draft({ lines: [line({ size: "500gr" })] });
    expect(d.rowWarnings["f1|500gr"]).toContain("Harga di daftar Rp 30.000");
    expect(d.items["f1|500gr"].touched).toBe(true); // the paper's price is kept
  });
  it("says so when a product isn't known instead of dropping it", () => {
    const d = draft({ lines: [line({}), line({ written: "5 Nastar 500gr", flavor: null, amount: 225_000 })], total: 445_000 });
    expect(d.warnings.map((w) => w.text).join()).toContain("Nastar");
    expect(Object.keys(d.items)).toHaveLength(1);
  });
  it("finds a size the AI copied but left empty, and asks to check it", () => {
    const d = draft({ lines: [line({ written: "10 Keju 350 gr 22.000 220.000", size: null })] });
    expect(d.items["f1|350gr"].qty).toBe("10");
    expect(d.rowWarnings["f1|350gr"]).toContain("Ukurannya kurang jelas");
  });
  it("reads a single written price as the price of one when it is the list price", () => {
    const d = draft({ total: null, lines: [line({ unitPrice: null, amount: 22_000 })] });
    expect(d.items["f1|350gr"]).toEqual({ qty: "10", price: "22000", touched: false });
    expect(about(d)).toEqual(["items"]);
  });
  it("adds up the same product written twice", () => {
    expect(draft({ lines: [line({}), line({ qty: 5, amount: 110_000 })], total: 330_000 }).items["f1|350gr"].qty).toBe("15");
  });
  it("asks to check every line when there is nothing to compare with", () => {
    expect(about(draft({ total: null, lines: [line({ amount: null })] }))).toEqual(["items"]);
    expect(about(draft({ total: null }))).toEqual([]); // the amount proves the line
  });
  it("never assumes paid in silence", () => {
    expect(about(draft({ payment: null }))).toEqual(["payment"]);
    expect(draft({ payment: "SEBAGIAN", paid: 100_000 })).toMatchObject({ payMode: "SEBAGIAN", paidText: "100000", warnings: [] });
    expect(about(draft({ payment: "SEBAGIAN", paid: null }))).toEqual(["payment"]);
  });
});

describe("photoDate", () => {
  const today = "2027-01-03";
  it("takes the latest past day when the year isn't written", () => {
    expect(photoDate({ day: 30, month: 12, year: null }, today)).toEqual({ date: "2026-12-30" });
    expect(photoDate({ day: 2, month: 1, year: null }, today)).toEqual({ date: "2027-01-02" });
  });
  it("reads two-digit years and warns about impossible, future and old dates", () => {
    expect(photoDate({ day: 1, month: 1, year: 27 }, today)).toEqual({ date: "2027-01-01" });
    for (const r of [{ day: 31, month: 2, year: 2027 }, { day: 5, month: 1, year: 2027 }, { day: null, month: 1, year: 2027 }]) expect(photoDate(r, today)).toMatchObject({ date: today, warning: expect.any(String) });
    expect(photoDate({ day: 1, month: 1, year: 2026 }, today)).toMatchObject({ date: "2026-01-01", warning: expect.any(String) });
  });
});

describe("matchShop", () => {
  const shops = ["Toko Contoh Makmur", "Warung Contoh Bu Sri", "Kios Abadi 1", "Kios Abadi 2"];
  it("ignores case, titles and small misreadings", () => {
    expect(matchShop("tk. contoh makmur", shops)).toBe("Toko Contoh Makmur");
    expect(matchShop("Contoh Makmor", shops)).toBe("Toko Contoh Makmur");
  });
  it("understands a shortened name when only one shop fits", () => {
    expect(matchShop("Warung Bu Sri", shops)).toBe("Warung Contoh Bu Sri");
    expect(matchShop("Contoh", shops)).toBeNull();
  });
  it("doesn't pick between two that are equally close, or a different shop", () => {
    expect(matchShop("Kios Abadi", shops)).toBeNull();
    expect(matchShop("Toko Sentosa", shops)).toBeNull();
  });
  describe("two shops with one name", () => {
    const budi = "Pasar Contoh - Pak Budi";
    const tono = "Pasar Contoh - Pak Tono";
    it("picks the written owner, however the name is put", () => {
      for (const w of ["Pasar Contoh Pak Budi", "pasar contoh (bpk. budi)", "Pasar Contoh Budi", "Pak Budi", "Pasar Conto P. Budi"]) expect(matchShop(w, [budi, tono]), w).toBe(budi);
    });
    it("never takes another owner's shop, not even when it is the only one listed", () => {
      for (const w of ["Pasar Contoh Pak Budu", "Pasar Contoh - Pak Tono", "Pasar Contoh Bu Budi", "Pasar Contoh Pak B", "Pasar Contoh Tono"]) expect(matchShop(w, [budi]), w).toBeNull();
    });
    it("leaves the choice open when no owner is written and two fit", () => {
      expect(matchShop("Pasar Contoh", [budi, tono])).toBeNull();
      expect(matchShop("Pasar Contoh", [budi])).toBe(budi);
      expect(matchShop("Pasar Contoh Pak", [budi, tono])).toBeNull();
    });
    it("knows a shop that only has an owner's name, or a place behind it", () => {
      expect(matchShop("Ibu Ani", ["Bu Ani", "Bu Ana"])).toBe("Bu Ani");
      expect(matchShop("Bu Ana", ["Bu Ani"])).toBeNull();
      expect(matchShop("Bu Ana Kota", ["Bu Ani - Kota"])).toBeNull();
    });
    it("doesn't take a shop listed without an owner for one that has it", () => {
      expect(matchShop("Sumber Contoh Abadi Jaya Makmur Bu Ani", ["Sumber Contoh Abadi Jaya Makmur"])).toBeNull();
    });
    it("names the shops to check", () => {
      expect(similarShops("Pasar Contoh Pak Edi", [budi, tono, "Kios Lain"])).toEqual([budi, tono]);
      expect(similarShops("Kenanga", [budi, tono])).toEqual([]);
      const { customer, warnings } = draftFromPhoto(reading({ shop: "Pasar Contoh Pak Edi" }), { ...catalog, customers: [budi] });
      expect(customer).toBe("Pasar Contoh Pak Edi");
      expect(warnings.find((w) => w.about === "shop")?.text).toContain(budi);
    });
  });
});

describe("namedIn", () => {
  it("takes the one name that is really written", () => {
    expect(namedIn("5 Wijen 350gr 20.000", ["150gr", "350gr"])).toBe("350gr");
    expect(namedIn("5 wijen, 350 GR", ["150gr", "350gr"])).toBe("350gr");
  });
  it("doesn't guess: part of a word, two names, or none", () => {
    expect(namedIn("5 Wijen 1350gr", ["350gr"])).toBeNull();
    expect(namedIn("Wijen 150gr 350gr", ["150gr", "350gr"])).toBeNull();
    expect(namedIn("5 Nastar 500gr", ["Keju", "Wijen"])).toBeNull();
  });
});
