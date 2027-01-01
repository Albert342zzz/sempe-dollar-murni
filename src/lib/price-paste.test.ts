import { describe, expect, it } from "vitest";
import { parsePricePaste } from "./price-paste";

const flavors = [{ id: "wijen", name: "Wijen" }, { id: "keju", name: "Keju" }, { id: "kopi", name: "Kopi" }];
const sizes = [{ label: "230gr" }, { label: "3kg (karton)" }];
const parse = (text: string) => parsePricePaste(text, flavors, sizes);

describe("parsePricePaste", () => {
  it("reads the general list and a group, with several flavors on one line", () => {
    const got = parse("Harga Eceran\nRasa | 230 gr | 3 kg (Karton)\nWijen | 10.000 | Rp 100.000\nKeju, Kopi | 12500 | -\n\nHarga Kulakan\nRasa | 230gr\nWijen | 9.000");
    expect(got).toEqual({
      lists: [
        {
          name: null,
          prices: [
            { flavorId: "wijen", sizeLabel: "230gr", price: 10_000 },
            { flavorId: "wijen", sizeLabel: "3kg (karton)", price: 100_000 },
            { flavorId: "keju", sizeLabel: "230gr", price: 12_500 },
            { flavorId: "kopi", sizeLabel: "230gr", price: 12_500 },
          ],
        },
        { name: "Kulakan", prices: [{ flavorId: "wijen", sizeLabel: "230gr", price: 9_000 }] },
      ],
      newSizes: [],
      problems: [],
    });
  });

  it("names a new size once, for every list", () => {
    const got = parse("Eceran\nRasa | Toples  Kecil\nWijen | 10.000\nKulakan\nRasa | toples kecil\nWijen | 9.000");
    expect(got.newSizes).toEqual(["Toples Kecil"]);
    expect(got.lists.map((l) => l.prices[0].sizeLabel)).toEqual(["Toples Kecil", "Toples Kecil"]);
    expect(got.problems).toEqual([]);
  });

  it("reads tabs from a spreadsheet, and a Markdown table", () => {
    expect(parse("Eceran\nRasa\t230gr\t3kg (karton)\nWijen\t\t100.000").lists[0].prices).toEqual([{ flavorId: "wijen", sizeLabel: "3kg (karton)", price: 100_000 }]);
    expect(parse("Eceran\n| Rasa | 230gr |\n|---|---|\n| Wijen | 10.000 |")).toMatchObject({ problems: [], lists: [{ prices: [{ price: 10_000 }] }] });
  });

  it.each([
    ["Rasa | 230gr\nWijen | 10.000", "nama daftarnya"],
    ["Eceran\nWijen | 10.000", "belum ada"],
    ["Eceran\nRasa | 230gr\nVanila | 10.000", 'rasa "Vanila" tidak ada'],
    ["Eceran\nRasa | 230gr\nWijen | 10", 'harga "10" tidak terbaca'],
    ["Eceran\nRasa | 230gr\nWijen | 10.00", 'harga "10.00" tidak terbaca'],
    ["Eceran\nRasa | 230gr\nWijen | 10.000 | 11.000", "lebih banyak"],
    ["Eceran\nRasa | 230gr\nWijen | 10.000\nWijen | 11.000", "ditulis dua kali"],
    ["Eceran\nRasa | 230gr | 230 gr\nWijen | 10.000 | 11.000", "ditulis dua kali"],
    ["Eceran\nRasa | 230gr\nWijen | 10.000\nUmum\nRasa | 230gr\nWijen | 9.000", "ditulis dua kali"],
    ["Eceran", "belum ada harganya"],
  ])("refuses %j", (text, problem) => {
    expect(parse(text).problems.join(" ")).toContain(problem);
  });
});
