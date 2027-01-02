import { describe, expect, it } from "vitest";
import { bottlePrice, isGasName, isGasPurchase, withGas } from "./gas-cost";
import { sharedPerBatch } from "./hpp";

describe("gas in the HPP", () => {
  it("takes the price of one bottle, not of the whole purchase", () => {
    expect(bottlePrice({ qty: 6, unitPrice: null, amount: 132_000 })).toBe(22_000);
    expect(bottlePrice({ qty: 3, unitPrice: 20_000, amount: 61_000 })).toBe(20_333); // what was really paid
    expect(bottlePrice({ qty: null, unitPrice: 20_000, amount: 60_000 })).toBe(20_000);
    expect(bottlePrice({ qty: null, unitPrice: null, amount: 132_000 })).toBeNull();
  });
  it("replaces gas typed before, never both", () => {
    const typed = [{ id: 1, name: "Gas elpiji", amount: 600_000, batches: 60 }, { id: 2, name: "Listrik", amount: 20_000, batches: 10 }];
    const price = { price: 22_000, date: "2027-01-02" };
    expect(sharedPerBatch(withGas(typed, null, 4))).toBe(12_000);
    expect(sharedPerBatch(withGas(typed, price, null))).toBe(12_000);
    expect(sharedPerBatch(withGas(typed, price, 4))).toBe(7_500);
  });
  it("knows gas by its name", () => {
    expect(["Gas", " gas ", "GAS"].every(isGasPurchase)).toBe(true);
    expect(["Regulator gas", "Gas elpiji", "Gasing"].some(isGasPurchase)).toBe(false);
    expect(["gas", "Gas 3 kg", "LPG", "Elpiji"].every(isGasName)).toBe(true);
    expect(["Listrik", "Gasing", "Ragasi"].some(isGasName)).toBe(false);
  });
});
