import { describe, expect, it } from "vitest";
import { debtFor, draftFromLines, draftTotals, linesFromDraft, payModeOf, initials, receiptText, shopKey, shopList, sizeTabs, waLink, waPhone, findTwinReceipt, duplicateQuestion } from "./nota";

const flavorIds = ["original", "keju"];
const sizes = ["250 gr", "500 gr"];

describe("nota helpers", () => {
  it("matches shop names like the server does", () => {
    expect(shopKey("  Toko   Sari Rasa ")).toBe("toko sari rasa");
  });

  it("turns a saved receipt into form items and back, in catalog order", () => {
    const items = draftFromLines(
      [
        { flavorId: "keju", size: "250 gr", qty: 5, unitPrice: 12_000 },
        { flavorId: "original", size: "500 gr", qty: 2, unitPrice: 20_000 },
      ],
      flavorIds,
      sizes,
    );
    expect(items).not.toBeNull();
    expect(linesFromDraft(items!, flavorIds, sizes)).toEqual([
      { flavorId: "original", sizeLabel: "500 gr", qty: 2, unitPrice: 20_000 },
      { flavorId: "keju", sizeLabel: "250 gr", qty: 5, unitPrice: 12_000 },
    ]);
    expect(draftTotals(items!)).toEqual({ amount: 100_000, qty: 7 });
  });

  it("refuses receipts the phone form can't show", () => {
    expect(draftFromLines([{ flavorId: null, size: "250 gr", qty: 1, unitPrice: 1 }], flavorIds, sizes)).toBeNull();
    expect(draftFromLines([{ flavorId: "keju", size: "1 kg", qty: 1, unitPrice: 1 }], flavorIds, sizes)).toBeNull();
    const twice = { flavorId: "keju", size: "250 gr", qty: 1, unitPrice: 1 };
    expect(draftFromLines([twice, twice], flavorIds, sizes)).toBeNull();
  });

  it("skips empty quantities", () => {
    const items = { "keju|250 gr": { qty: "", price: "12000", touched: false }, "keju|500 gr": { qty: "0", price: "1", touched: false } };
    expect(linesFromDraft(items, flavorIds, sizes)).toEqual([]);
  });

  it("works out the piutang from how it was paid", () => {
    expect(debtFor("LUNAS", 100_000, 0)).toBe(0);
    expect(debtFor("BELUM", 100_000, 0)).toBe(100_000);
    expect(debtFor("SEBAGIAN", 100_000, 30_000)).toBe(70_000);
    expect(debtFor("SEBAGIAN", 100_000, 150_000)).toBe(0);
    expect(payModeOf(0, 100_000)).toBe("LUNAS");
    expect(payModeOf(100_000, 100_000)).toBe("BELUM");
    expect(payModeOf(70_000, 100_000)).toBe("SEBAGIAN");
  });

  it("lists shops with a recent order first, then the rest, once each", () => {
    const last = (name: string, date: string) => ({ name, date, total: 1, lines: [] });
    const all = shopList([last("Toko B", "2027-01-04"), last("toko a ", "2027-01-05")], ["Toko A", "Toko C", "Toko B", ""], "");
    expect(all.map((s) => s.name)).toEqual(["toko a", "Toko B", "Toko C"]);
    expect(all[2].last).toBeNull();
    expect(shopList([last("Toko B", "2027-01-04")], ["Toko C"], "  toko C ").map((s) => s.name)).toEqual(["Toko C"]);
    expect(shopList([], ["A", "B", "C"], "", 2)).toHaveLength(2);
  });

  it("makes initials and finds WhatsApp numbers", () => {
    expect(initials("Toko Sari Rasa")).toBe("SR");
    expect(initials("Bu Yanti")).toBe("BY");
    expect(initials("  ")).toBe("?");
    expect(waPhone("Jl. Mawar 3, 0812-3456-7890")).toBe("6281234567890");
    expect(waPhone("+62 812 3456 789")).toBe("628123456789");
    expect(waPhone("telp (021) 555 1234")).toBeNull();
    expect(waPhone("")).toBeNull();
  });

  it("writes the receipt as a WhatsApp message", () => {
    const base = { date: "2027-01-04", customer: "Toko A", lines: [{ name: "Keju", size: "250 gr", qty: 2, unitPrice: 12_000 }] };
    const lunas = receiptText({ ...base, debt: 0 });
    expect(lunas).toContain("Toko: Toko A");
    expect(lunas).toContain("2 x Rp 12.000 = Rp 24.000");
    expect(lunas).toContain("*Total: Rp 24.000*");
    expect(lunas).toContain("\nLunas\n");
    expect(receiptText({ ...base, debt: 24_000 })).toContain("Belum dibayar, utang Rp 24.000");
    expect(receiptText({ ...base, debt: 14_000 })).toContain("Sudah dibayar Rp 10.000, sisa utang Rp 14.000");
    expect(receiptText({ ...base, debt: 14_000, paidLater: 14_000 })).toContain("Lunas (utang sudah dibayar)");
    expect(waLink(null, "a b")).toBe("https://wa.me/?text=a%20b");
  });
});

describe("twin receipts", () => {
  const sameDay = [
    { code: "2027-01-003", records: [{ amount: 100_000 }, { amount: 50_000 }] },
    { code: "2027-01-007", records: [{ amount: 90_000 }] },
  ];

  it("finds a receipt of that day with exactly the same total", () => {
    expect(findTwinReceipt(sameDay, 150_000)?.code).toBe("2027-01-003");
    expect(findTwinReceipt(sameDay, 150_001)).toBeNull();
    expect(findTwinReceipt([], 150_000)).toBeNull();
  });

  it("asks in plain words", () => {
    expect(duplicateQuestion("2027-01-003", "Toko Contoh", 150_000)).toBe(
      "Nota 2027-01-003 untuk Toko Contoh di tanggal ini dengan total Rp 150.000 sudah tercatat. Simpan lagi sebagai nota baru?",
    );
    expect(duplicateQuestion("", " ", 5_000)).toContain("Sebuah nota untuk pembeli tanpa nama");
  });
});

describe("size tabs", () => {
  const all = ["250 gr", "500 gr", "FBM"];
  const catalog = ["250 gr", "500 gr"];

  it("keeps every size of the catalog when only one has a price", () => {
    expect(sizeTabs(all, catalog, (s) => s === "250 gr")).toEqual(catalog);
    expect(sizeTabs(all, catalog, () => false)).toEqual(catalog);
  });

  it("adds a packaging that is only sold once it is used", () => {
    expect(sizeTabs(all, catalog, (s) => s === "FBM")).toEqual(all);
    expect(sizeTabs(["FBM"], [], () => false)).toEqual(["FBM"]);
  });
});
