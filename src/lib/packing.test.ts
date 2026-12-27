import { describe, expect, it } from "vitest";
import { checkPacked, estimateOutput, leftoverAt, leftoverRows, packedKg, packedText, parseKg, type LeftoverRow } from "./packing";
import { periodStock, stockValue, type StockMove } from "./product-stock";

const sizes = [
  { id: 1, label: "250gr" },
  { id: 2, label: "3kg (karton)" },
  { id: 3, label: "Toples", netGrams: 1800 },
  { id: 4, label: "Campur" },
];

describe("what came out of a run", () => {
  it("2 recipes, 11 cartons of 3kg and 1.5 kg left: about 34.5 kg", () => {
    const { kg, unknown } = packedKg([{ sizeId: 2, qty: 11 }], sizes);
    expect({ kg, unknown }).toEqual({ kg: 33, unknown: false });
    expect(estimateOutput(kg, 1.5, 0)).toBe(34.5);
  });

  it("an old leftover packed along is not counted as this run's output", () => {
    expect(estimateOutput(36, 0.4, 1.5)).toBe(34.9);
    expect(estimateOutput(0, 0, 1.5)).toBe(0); // never negative
  });

  it("uses the entered net weight and says when a size has none", () => {
    expect(packedKg([{ sizeId: 3, qty: 2 }, { sizeId: 4, qty: 5 }], sizes)).toEqual({ kg: 3.6, unknown: true });
  });
});

describe("leftover", () => {
  const rows: LeftoverRow[] = [
    { flavorId: "keju", date: "2027-01-04", qtyKg: 1.5, productionId: 1 },
    { flavorId: "keju", date: "2027-01-05", qtyKg: 0.7, productionId: 2 },
    { flavorId: "wijen", date: "2027-01-05", qtyKg: 9, productionId: 3 },
    { flavorId: "keju", date: "2027-01-06", qtyKg: -2.2, productionId: 4 },
    { flavorId: "keju", date: "2027-01-06", qtyKg: 0.3, productionId: 4 },
  ];

  it("adds up day after day until it is used", () => {
    expect(leftoverAt(rows, "keju", "2027-01-04")).toBe(1.5);
    expect(leftoverAt(rows, "keju", "2027-01-05")).toBe(2.2);
    expect(leftoverAt(rows, "keju", "2027-01-06")).toBe(0.3);
  });

  it("leaves out the run being edited, so it can use the same leftover again", () => {
    expect(leftoverAt(rows, "keju", "2027-01-06", 4)).toBe(2.2);
  });

  it("writes one row for what was used and one for what is kept", () => {
    expect(leftoverRows(1.5, 0.4)).toEqual([-1.5, 0.4]);
    expect(leftoverRows(0, 0)).toEqual([]);
  });
});

describe("typed input", () => {
  it("reads kilos with a comma or a point", () => {
    expect(["1,5", "1.5", "", " 2 ", ",5"].map(parseKg)).toEqual([1.5, 1.5, 0, 2, 0.5]);
    expect(["1,2,3", "abc", "-1"].map(parseKg)).toEqual([null, null, null]);
  });

  it("keeps filled sizes only and refuses doubles, negatives and halves", () => {
    expect(checkPacked([{ sizeId: 1, qty: 4 }, { sizeId: 2, qty: 0 }])).toEqual([{ sizeId: 1, qty: 4 }]);
    for (const bad of [[{ sizeId: 1, qty: -1 }], [{ sizeId: 1, qty: 1.5 }], [{ sizeId: 1, qty: 1 }, { sizeId: 1, qty: 2 }]]) expect(typeof checkPacked(bad)).toBe("string");
    expect(checkPacked(undefined)).toEqual([]);
  });

  it("writes packages as text", () => {
    expect(packedText([{ label: "3kg", qty: 11 }, { label: "250gr", qty: 1200 }])).toBe("11 × 3kg, 1.200 × 250gr");
  });
});

describe("packing into another size", () => {
  const moves: StockMove[] = [
    { date: "2027-01-01", key: "keju|2", type: "OPNAME", qty: 10 },
    { date: "2027-01-01", key: "keju|1", type: "OPNAME", qty: 3 },
    { date: "2027-01-08", key: "keju|2", type: "KEMAS_KELUAR", qty: 5 },
    { date: "2027-01-08", key: "keju|1", type: "KEMAS_MASUK", qty: 58 },
  ];

  it("moves stock from one size to the other without looking like a correction", () => {
    const rows = periodStock(moves, [{ date: "2027-01-09", key: "keju|1", qty: 8 }], "2027-01-01", "2027-02-01");
    expect(rows.get("keju|2")).toMatchObject({ opening: 10, repack: -5, masuk: 0, rusak: 0, adjust: 0, closing: 5 });
    expect(rows.get("keju|1")).toMatchObject({ opening: 3, repack: 58, sold: 8, adjust: 0, closing: 53 });
  });

  it("changes the value of the stock with it", () => {
    const value = (day: string) => stockValue(moves, [], day, (k) => (k === "keju|2" ? 120 : 11)).value;
    expect(value("2027-01-08")).toBe(10 * 120 + 3 * 11);
    expect(value("2027-01-09")).toBe(5 * 120 + 61 * 11);
  });
});
