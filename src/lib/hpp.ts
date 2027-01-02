// HPP (cost of goods) and material needs: pure calculations, no AI.
//
//   HPP per piece = net weight x (batch cost / batch yield) + packaging
//   untung (markup) = (selling price - HPP) / HPP
//
// Materials are valued at their weighted average purchase price (the real cost
// of what's in stock) or, to estimate today's margin, at the latest purchase
// price (what restocking costs now). When anything is missing the HPP is
// reported as incomplete instead of showing a partial, misleadingly low number.

import type { GasPrice } from "@/lib/gas-cost";
import type { WageCost } from "@/lib/wage-cost";
import {
  MATERIAL_UNITS,
  type LastBuy,
  type MaterialCategory,
  type Pack,
} from "@/lib/materials";

export type MaterialCost = {
  id: number;
  name: string;
  unit: string;
  category: MaterialCategory;
  archived: boolean;
  avgPrice: number | null; // per `unit`
  lastPrice?: number | null; // per `unit`, latest purchase
  lastBuy?: LastBuy | null;
  stock: number;
  minStock: number;
  pack?: Pack | null; // how it is bought, e.g. a 25 kg "karung"
  pieceGrams?: number | null; // see unitsFor
  countedSince?: string | null; // see replayMovements
};

export type Ingredient = { materialId: number; qty: number; unit: string };

export type RecipeData = {
  flavorId: string;
  yieldKg: number;
  otherCost: number; // everything besides ingredients, per batch: ownCost + the shared costs
  ownCost?: number; // the part only this flavor has
  items: Ingredient[];
};

// Gas, wages, electricity: the same for every flavor. `amount` is spent once
// per `batches` recipes ("one bottle of gas lasts 4 recipes").
// `wages`: worked out from Absensi (lib/wage-cost), not typed. `gas`: the price
// comes from the latest purchase (lib/gas-cost).
export type SharedCost = { id: number; name: string; amount: number; batches: number; wages?: WageCost; gas?: GasPrice };

export const perBatch = (c: { amount: number; batches: number }) => (c.batches > 0 ? c.amount / c.batches : 0);
export const sharedPerBatch = (costs: { amount: number; batches: number }[]) => costs.reduce((s, c) => s + perBatch(c), 0);

export type SellPrice = { flavorId: string; sizeId: number; price: number };

// A packaging size. `netGrams` is the real net weight when it differs from
// the label (a "800gr" box filled with 700 g); empty means "as labelled".
export type SizeInfo = { id: number; label: string; netGrams?: number | null };

// Everything needed to compute HPP and shopping lists, as plain values.
export type HppData = {
  flavors: { id: string; name: string }[];
  sizes: SizeInfo[];
  prices: SellPrice[]; // the general price list
  // Price groups ("golongan harga"); a missing price means the general one.
  tiers?: { id: number; name: string; prices: SellPrice[] }[];
  materials: MaterialCost[];
  recipes: RecipeData[];
  sharedCosts?: SharedCost[]; // already inside each recipe's otherCost
  packaging: { sizeId: number; items: Ingredient[] }[];
};

// Selling prices of a price group: its own, else the general price. Null or
// an unknown group gives the general list.
export function tierPrices(data: HppData, tierId: number | null): SellPrice[] {
  const tier = tierId === null ? undefined : data.tiers?.find((t) => t.id === tierId);
  if (!tier) return data.prices;
  const out = new Map(data.prices.map((p) => [`${p.flavorId}:${p.sizeId}`, p]));
  for (const p of tier.prices) out.set(`${p.flavorId}:${p.sizeId}`, p);
  return [...out.values()];
}

// Which unit price a calculation uses.
export type PriceOf = (m: MaterialCost) => number | null;
export const byAvg: PriceOf = (m) => m.avgPrice;
export const byLast: PriceOf = (m) => m.lastPrice ?? m.avgPrice;

const UNIT_FACTORS: Record<string, { kind: string; factor: number }> = {
  gram: { kind: "mass", factor: 1 },
  kg: { kind: "mass", factor: 1000 },
  ml: { kind: "volume", factor: 1 },
  liter: { kind: "volume", factor: 1000 },
};

// Converts between units; null when they don't measure the same thing.
export function convertQty(qty: number, from: string, to: string): number | null {
  if (from === to) return qty;
  const a = UNIT_FACTORS[from];
  const b = UNIT_FACTORS[to];
  if (!a || !b || a.kind !== b.kind) return null;
  return (qty * a.factor) / b.factor;
}

export function compatibleUnits(unit: string): string[] {
  return MATERIAL_UNITS.filter((u) => convertQty(1, u, unit) !== null);
}

// Things counted per piece but used by weight (coconut: bought per pcs, in the
// recipe in kg), or the other way round (eggs: bought per kg, used per pcs).
// `pieceGrams` is the average weight of one `unit`, or of one pcs when the
// unit is a weight itself.
export type Measured = { unit: string; pieceGrams?: number | null };

export const isWeight = (unit: string) => UNIT_FACTORS[unit]?.kind === "mass";

// A quantity in the unit the material is kept in; null when that is unknown.
export function inStockUnit(qty: number, from: string, m: Measured): number | null {
  const direct = convertQty(qty, from, m.unit);
  if (direct !== null) return direct;
  if (!m.pieceGrams || m.pieceGrams <= 0) return null;
  if (isWeight(m.unit)) return from === "pcs" ? convertQty(qty * m.pieceGrams, "gram", m.unit) : null;
  const grams = convertQty(qty, from, "gram");
  return grams === null ? null : grams / m.pieceGrams;
}

// Units a recipe may use. The ones that need a weight per piece are offered
// too; the form then asks for it.
export function unitsFor(m: Measured): string[] {
  const direct = compatibleUnits(m.unit);
  return [...direct, ...(isWeight(m.unit) ? ["pcs"] : ["kg", "gram"])];
}
export const needsPieceWeight = (unit: string, m: Measured) => convertQty(1, unit, m.unit) === null;

// "1 pcs kira-kira 400 gram"
export const pieceText = (m: Measured) =>
  m.pieceGrams ? `1 ${isWeight(m.unit) ? "pcs" : m.unit} kira-kira ${m.pieceGrams.toLocaleString("id-ID")} gram` : null;

// Net weight from a size label: "250gr" -> 0.25, "3kg (karton)" -> 3.
export function sizeKg(label: string): number | null {
  const m = /^\s*(\d+(?:[.,]\d+)?)\s*(kg|gram|gr|g)\b/i.exec(label);
  if (!m) return null;
  const n = Number(m[1].replace(",", "."));
  const kg = m[2].toLowerCase() === "kg" ? n : n / 1000;
  return kg > 0 ? kg : null;
}

// Net weight of a size in kg: the entered weight, else the one in its label.
export function netKg(size: { label: string; netGrams?: number | null }): number | null {
  return size.netGrams && size.netGrams > 0 ? size.netGrams / 1000 : sizeKg(size.label);
}

export function ingredientsCost(
  items: Ingredient[],
  materials: Map<number, MaterialCost>,
  price: PriceOf = byAvg
): { cost: number; missing: string[] } {
  let cost = 0;
  const missing: string[] = [];
  for (const item of items) {
    const m = materials.get(item.materialId);
    const base = m ? inStockUnit(item.qty, item.unit, m) : null;
    if (!m || base === null) missing.push(`${m?.name ?? "Bahan"}: satuan tidak cocok`);
    else {
      const p = price(m);
      if (p === null) missing.push(`${m.name}: belum ada harga`);
      else cost += base * p;
    }
  }
  return { cost, missing };
}

export function doughCostPerKg(
  recipe: RecipeData,
  materials: Map<number, MaterialCost>,
  price: PriceOf = byAvg
): { cost: number; missing: string[] } {
  const { cost, missing } = ingredientsCost(recipe.items, materials, price);
  return { cost: (cost + recipe.otherCost) / recipe.yieldKg, missing };
}

export type ProductCost =
  | { ok: true; hpp: number; dough: number; other: number; packaging: number } // `other` is the part of `dough` that isn't ingredients
  | { ok: false; missing: string[] };

export function productCost(
  recipe: RecipeData | undefined,
  packaging: Ingredient[],
  kg: number | null,
  materials: Map<number, MaterialCost>,
  price: PriceOf = byAvg
): ProductCost {
  const missing: string[] = [];
  if (kg === null) missing.push("Berat ukuran tidak dikenali");
  if (!recipe) missing.push("Resep belum diisi");
  if (packaging.length === 0) missing.push("Kemasan belum diisi");

  const dough = recipe
    ? doughCostPerKg(recipe, materials, price)
    : { cost: 0, missing: [] };
  const pack = ingredientsCost(packaging, materials, price);
  missing.push(...dough.missing, ...pack.missing);

  if (missing.length > 0 || kg === null) {
    return { ok: false, missing: [...new Set(missing)] };
  }
  const doughCost = dough.cost * kg;
  return {
    ok: true,
    hpp: doughCost + pack.cost,
    dough: doughCost,
    other: recipe ? (recipe.otherCost / recipe.yieldKg) * kg : 0,
    packaging: pack.cost,
  };
}

// Share of the selling price left after HPP (0.25 = 25%).
export function marginOf(price: number, hpp: number): number | null {
  return price > 0 ? (price - hpp) / price : null;
}

// Profit as a share of HPP, the way the business has always counted it
// ("untung 27% dari modal"): (price - HPP) / HPP. Null when unpriced.
export function markupOf(price: number, hpp: number): number | null {
  return price > 0 && hpp > 0 ? (price - hpp) / hpp : null;
}

// A purchase whose unit price moved at least `threshold` away from the
// average price before it, on or after `since` (YYYY-MM-DD).
export type PriceChange = {
  material: MaterialCost;
  date: string;
  before: number;
  after: number;
  change: number; // 0.5 = 50% more expensive
};

export const PRICE_ALERT = 0.15;

export function priceChanges(
  materials: MaterialCost[],
  since: string,
  threshold = PRICE_ALERT
): PriceChange[] {
  return materials
    .flatMap((m) => {
      const b = m.lastBuy;
      if (m.archived || !b || b.before === null || b.before <= 0 || b.date < since) {
        return [];
      }
      const change = b.price / b.before - 1;
      return Math.abs(change) >= threshold
        ? [{ material: m, date: b.date, before: b.before, after: b.price, change }]
        : [];
    })
    .sort((a, b) => Math.abs(b.change) - Math.abs(a.change));
}

export type ProductImpact = {
  flavorId: string;
  flavor: string;
  sizeId: number;
  size: string;
  price: number; // selling price, 0 when not set
  before: number; // HPP with the material at its old price
  after: number; // HPP at the new price
  markupBefore: number | null; // profit as a share of HPP
  markupAfter: number | null;
};

// How one material's price change moves the HPP of every product that uses
// it: from `oldPrice` to `newPrice` (default: its latest purchase price, so
// a purchase that just happened). Other materials stay at their latest
// purchase price on both sides.
export function priceImpact(
  materialId: number,
  oldPrice: number,
  data: HppData,
  newPrice?: number
): ProductImpact[] {
  const materials = new Map(data.materials.map((m) => [m.id, m]));
  const recipes = new Map(data.recipes.map((r) => [r.flavorId, r]));
  const packaging = new Map(data.packaging.map((p) => [p.sizeId, p.items]));
  const prices = new Map(data.prices.map((p) => [`${p.flavorId}:${p.sizeId}`, p.price]));
  const old: PriceOf = (m) => (m.id === materialId ? oldPrice : byLast(m));
  const next: PriceOf =
    newPrice === undefined ? byLast : (m) => (m.id === materialId ? newPrice : byLast(m));
  const uses = (items: Ingredient[] | undefined) =>
    items?.some((i) => i.materialId === materialId) ?? false;

  const rows: ProductImpact[] = [];
  for (const f of data.flavors) {
    const recipe = recipes.get(f.id);
    for (const s of data.sizes) {
      const pack = packaging.get(s.id) ?? [];
      if (!uses(recipe?.items) && !uses(pack)) continue;
      const kg = netKg(s);
      const now = productCost(recipe, pack, kg, materials, next);
      const was = productCost(recipe, pack, kg, materials, old);
      if (!now.ok || !was.ok) continue;
      const price = prices.get(`${f.id}:${s.id}`) ?? 0;
      rows.push({
        flavorId: f.id,
        flavor: f.name,
        sizeId: s.id,
        size: s.label,
        price,
        before: was.hpp,
        after: now.hpp,
        markupBefore: markupOf(price, was.hpp),
        markupAfter: markupOf(price, now.hpp),
      });
    }
  }
  return rows.sort(
    (a, b) => (a.markupAfter ?? Infinity) - (b.markupAfter ?? Infinity)
  );
}

// HPP per kg of each production run, and per month (weighted by kg).
export type ProductionCost = {
  date: string; // YYYY-MM-DD
  flavorId: string | null;
  flavor: string;
  outputKg: number;
  cost: number; // materials + other costs
  complete: boolean;
};

export function hppHistory(runs: ProductionCost[]) {
  const points = runs
    .filter((r) => r.complete && r.outputKg > 0)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((r) => ({ ...r, perKg: r.cost / r.outputKg }));
  const months = [...new Set(points.map((p) => p.date.slice(0, 7)))].sort();
  const byFlavor = new Map<string, Map<string, { cost: number; kg: number }>>();
  for (const p of points) {
    const row = byFlavor.get(p.flavor) ?? new Map();
    const m = row.get(p.date.slice(0, 7)) ?? { cost: 0, kg: 0 };
    m.cost += p.cost;
    m.kg += p.outputKg;
    row.set(p.date.slice(0, 7), m);
    byFlavor.set(p.flavor, row);
  }
  const monthly = [...byFlavor]
    .map(([flavor, row]) => ({
      flavor,
      perKg: months.map((m) => {
        const v = row.get(m);
        return v ? v.cost / v.kg : null;
      }),
    }))
    .sort((a, b) => a.flavor.localeCompare(b.flavor));
  return { points, months, monthly };
}

export type PlannedProduct = { flavorId: string; sizeId: number; qty: number };

export type ShoppingRow = {
  material: MaterialCost;
  need: number; // in the material's unit
  toBuy: number;
  cost: number | null; // null when the price is unknown
};

const COUNTED = ["pcs", "pak", "dus"];
const ceil3 = (n: number) => Math.ceil(Math.round(n * 1e6) / 1e3) / 1e3;

export function shoppingList(
  plan: PlannedProduct[],
  ctx: {
    recipes: Map<string, RecipeData>;
    packaging: Map<number, Ingredient[]>;
    sizes: SizeInfo[];
    materials: Map<number, MaterialCost>;
  },
  keepMinStock = false
): { rows: ShoppingRow[]; noRecipe: string[]; noPackaging: number[] } {
  const needs = new Map<number, number>();
  const noRecipe = new Set<string>();
  const noPackaging = new Set<number>();
  const kgBySize = new Map(ctx.sizes.map((s) => [s.id, netKg(s)]));

  function add(items: Ingredient[], times: number) {
    for (const item of items) {
      const m = ctx.materials.get(item.materialId);
      const base = m ? inStockUnit(item.qty, item.unit, m) : null;
      if (base === null) continue;
      needs.set(item.materialId, (needs.get(item.materialId) ?? 0) + base * times);
    }
  }

  for (const p of plan) {
    if (p.qty <= 0) continue;
    const recipe = ctx.recipes.get(p.flavorId);
    const kg = kgBySize.get(p.sizeId) ?? null;
    if (recipe && kg !== null) add(recipe.items, (p.qty * kg) / recipe.yieldKg);
    else noRecipe.add(p.flavorId);

    const packaging = ctx.packaging.get(p.sizeId) ?? [];
    if (packaging.length > 0) add(packaging, p.qty);
    else noPackaging.add(p.sizeId);
  }

  return { rows: toShoppingRows(needs, ctx.materials, keepMinStock), noRecipe: [...noRecipe], noPackaging: [...noPackaging] };
}

// What to buy to cover `needs` (material id → quantity in its own unit), most
// important first: what is short, then what is in stock.
export function toShoppingRows(needs: Map<number, number>, materials: Map<number, MaterialCost>, keepMinStock = false): ShoppingRow[] {
  const rows = [...needs].map(([id, raw]) => {
    const material = materials.get(id)!;
    const need = ceil3(raw);
    const reserve = keepMinStock ? material.minStock : 0;
    const short = Math.max(0, ceil3(need + reserve - material.stock));
    // Nobody sells 12,4 coconuts.
    const toBuy = COUNTED.includes(material.unit) ? Math.ceil(short) : short;
    // Restocking is paid at today's price, so estimate with the latest one.
    const unitPrice = byLast(material);
    const cost = toBuy === 0 ? 0 : unitPrice === null ? null : toBuy * unitPrice;
    return { material, need, toBuy, cost };
  });
  rows.sort(
    (a, b) =>
      Number(b.toBuy > 0) - Number(a.toBuy > 0) ||
      a.material.name.localeCompare(b.material.name)
  );
  return rows;
}

// HPP of every flavor × size that has a complete recipe and packaging,
// keyed "flavorId|sizeId".
export function hppTable(data: HppData, price: PriceOf = byAvg): Map<string, number> {
  const materials = new Map(data.materials.map((m) => [m.id, m]));
  const recipes = new Map(data.recipes.map((r) => [r.flavorId, r]));
  const packaging = new Map(data.packaging.map((p) => [p.sizeId, p.items]));
  const out = new Map<string, number>();
  for (const f of data.flavors) {
    for (const s of data.sizes) {
      const cost = productCost(recipes.get(f.id), packaging.get(s.id) ?? [], netKg(s), materials, price);
      if (cost.ok) out.set(`${f.id}|${s.id}`, cost.hpp);
    }
  }
  return out;
}
