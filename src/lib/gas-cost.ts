// Gas in the HPP (client-safe, no prisma). The price of one bottle is the latest
// purchase in the cash book; the admin only fills in, once, how many recipes a
// bottle lasts.

import { nameKey } from "@/lib/cashbook";
import type { SharedCost } from "@/lib/hpp";

export const GAS_KEY = "GAS";
export const GAS_NAME = "Gas"; // what a purchase is called in the cash book

// `price`: of one bottle, on the day of that purchase.
export type GasPrice = { price: number; date: string };

// A purchase of gas under "Bahan Baku & Produksi". Only this exact name, so a
// gas hose or regulator never becomes the price of a bottle.
export const isGasPurchase = (name: string) => nameKey(name) === nameKey(GAS_NAME);

// "Gas", "Gas elpiji 3 kg": a shared cost that would count the gas twice.
export const isGasName = (name: string) => /\b(gas|elpiji|lpg)\b/i.test(name);

// Null when the number of bottles is unknown: the total of six bottles must
// never pass for the price of one.
export function bottlePrice(e: { qty: number | null; unitPrice: number | null; amount: number }): number | null {
  if (e.qty !== null && e.qty > 0) return Math.round(e.amount / e.qty) || null;
  return e.unitPrice || null;
}

// The automatic gas takes the place of the gas typed before. That one keeps
// counting until both the price and the recipes per bottle are known, so the
// HPP doesn't drop.
export function withGas(typed: SharedCost[], price: GasPrice | null, batches: number | null): SharedCost[] {
  if (!price || !batches) return typed;
  return [{ id: 0, name: GAS_NAME, amount: price.price, batches, gas: price }, ...typed.filter((c) => !isGasName(c.name))];
}
