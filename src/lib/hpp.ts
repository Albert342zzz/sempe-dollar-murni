// HPP (cost of goods) and material needs: pure calculations, no AI.
//
//   HPP per piece = net weight x (batch cost / batch yield) + packaging
//
// Materials are valued at their weighted average purchase price. When anything
// is missing the HPP is reported as incomplete instead of showing a partial,
// misleadingly low number.

import { MATERIAL_UNITS, type MaterialCategory } from "@/lib/materials";

export type MaterialCost = {
  id: number;
  name: string;
  unit: string;
  category: MaterialCategory;
  archived: boolean;
  avgPrice: number | null; // per `unit`
  stock: number;
  minStock: number;
};

export type Ingredient = { materialId: number; qty: number; unit: string };

export type RecipeData = {
  flavorId: string;
  yieldKg: number;
  otherCost: number;
  items: Ingredient[];
};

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

// Net weight from a size label: "250gr" -> 0.25, "3kg (karton)" -> 3.
export function sizeKg(label: string): number | null {
  const m = /^\s*(\d+(?:[.,]\d+)?)\s*(kg|gram|gr|g)\b/i.exec(label);
  if (!m) return null;
  const n = Number(m[1].replace(",", "."));
  const kg = m[2].toLowerCase() === "kg" ? n : n / 1000;
  return kg > 0 ? kg : null;
}

export function ingredientsCost(
  items: Ingredient[],
  materials: Map<number, MaterialCost>
): { cost: number; missing: string[] } {
  let cost = 0;
  const missing: string[] = [];
  for (const item of items) {
    const m = materials.get(item.materialId);
    const base = m ? convertQty(item.qty, item.unit, m.unit) : null;
    if (!m || base === null) missing.push(`${m?.name ?? "Bahan"}: satuan tidak cocok`);
    else if (m.avgPrice === null) missing.push(`${m.name}: belum ada harga`);
    else cost += base * m.avgPrice;
  }
  return { cost, missing };
}

export function doughCostPerKg(
  recipe: RecipeData,
  materials: Map<number, MaterialCost>
): { cost: number; missing: string[] } {
  const { cost, missing } = ingredientsCost(recipe.items, materials);
  return { cost: (cost + recipe.otherCost) / recipe.yieldKg, missing };
}

export type ProductCost =
  | { ok: true; hpp: number; dough: number; packaging: number }
  | { ok: false; missing: string[] };

export function productCost(
  recipe: RecipeData | undefined,
  packaging: Ingredient[],
  kg: number | null,
  materials: Map<number, MaterialCost>
): ProductCost {
  const missing: string[] = [];
  if (kg === null) missing.push("Berat ukuran tidak dikenali");
  if (!recipe) missing.push("Resep belum diisi");
  if (packaging.length === 0) missing.push("Kemasan belum diisi");

  const dough = recipe
    ? doughCostPerKg(recipe, materials)
    : { cost: 0, missing: [] };
  const pack = ingredientsCost(packaging, materials);
  missing.push(...dough.missing, ...pack.missing);

  if (missing.length > 0 || kg === null) {
    return { ok: false, missing: [...new Set(missing)] };
  }
  const doughCost = dough.cost * kg;
  return {
    ok: true,
    hpp: doughCost + pack.cost,
    dough: doughCost,
    packaging: pack.cost,
  };
}

// Share of the selling price left after HPP (0.25 = 25%).
export function marginOf(price: number, hpp: number): number | null {
  return price > 0 ? (price - hpp) / price : null;
}

export type PlannedProduct = { flavorId: string; sizeId: number; qty: number };

export type ShoppingRow = {
  material: MaterialCost;
  need: number; // in the material's unit
  toBuy: number;
  cost: number | null; // null when the price is unknown
};

const ceil3 = (n: number) => Math.ceil(Math.round(n * 1e6) / 1e3) / 1e3;

export function shoppingList(
  plan: PlannedProduct[],
  ctx: {
    recipes: Map<string, RecipeData>;
    packaging: Map<number, Ingredient[]>;
    sizes: { id: number; label: string }[];
    materials: Map<number, MaterialCost>;
  },
  keepMinStock = false
): { rows: ShoppingRow[]; noRecipe: string[]; noPackaging: number[] } {
  const needs = new Map<number, number>();
  const noRecipe = new Set<string>();
  const noPackaging = new Set<number>();
  const kgBySize = new Map(ctx.sizes.map((s) => [s.id, sizeKg(s.label)]));

  function add(items: Ingredient[], times: number) {
    for (const item of items) {
      const m = ctx.materials.get(item.materialId);
      const base = m ? convertQty(item.qty, item.unit, m.unit) : null;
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

  const rows = [...needs].map(([id, raw]) => {
    const material = ctx.materials.get(id)!;
    const need = ceil3(raw);
    const reserve = keepMinStock ? material.minStock : 0;
    const toBuy = Math.max(0, ceil3(need + reserve - material.stock));
    const cost =
      toBuy === 0 ? 0 : material.avgPrice === null ? null : toBuy * material.avgPrice;
    return { material, need, toBuy, cost };
  });
  rows.sort(
    (a, b) =>
      Number(b.toBuy > 0) - Number(a.toBuy > 0) ||
      a.material.name.localeCompare(b.material.name)
  );

  return { rows, noRecipe: [...noRecipe], noPackaging: [...noPackaging] };
}
