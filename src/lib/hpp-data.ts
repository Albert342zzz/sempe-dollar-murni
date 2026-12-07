import { prisma } from "@/lib/prisma";
import { replayMovements, toMovement } from "@/lib/materials";
import type { Ingredient, MaterialCost, RecipeData } from "@/lib/hpp";

export type HppData = {
  flavors: { id: string; name: string }[];
  sizes: { id: number; label: string }[];
  prices: { flavorId: string; sizeId: number; price: number }[];
  materials: MaterialCost[];
  recipes: RecipeData[];
  packaging: { sizeId: number; items: Ingredient[] }[];
};

const toIngredient = (i: {
  materialId: number;
  qty: { toString(): string };
  unit: string;
}): Ingredient => ({
  materialId: i.materialId,
  qty: Number(i.qty.toString()),
  unit: i.unit,
});

// Everything needed to compute HPP and shopping lists, as plain values.
export async function loadHppData(): Promise<HppData> {
  const [flavors, sizes, prices, materials, recipes] = await Promise.all([
    prisma.flavor.findMany({
      orderBy: { createdAt: "asc" },
      select: { id: true, name: true },
    }),
    prisma.size.findMany({
      orderBy: { price: "asc" },
      include: { packaging: { orderBy: { id: "asc" } } },
    }),
    prisma.flavorPrice.findMany({
      select: { flavorId: true, sizeId: true, price: true },
    }),
    prisma.material.findMany({
      orderBy: { name: "asc" },
      include: { movements: true },
    }),
    prisma.recipe.findMany({ include: { items: { orderBy: { id: "asc" } } } }),
  ]);

  return {
    flavors,
    sizes: sizes.map((s) => ({ id: s.id, label: s.label })),
    prices,
    materials: materials.map((m) => {
      const { stock, avgPrice } = replayMovements(m.movements.map(toMovement));
      return {
        id: m.id,
        name: m.name,
        unit: m.unit,
        category: m.category,
        archived: m.archived,
        avgPrice,
        stock,
        minStock: Number(m.minStock),
      };
    }),
    recipes: recipes.map((r) => ({
      flavorId: r.flavorId,
      yieldKg: Number(r.yieldKg),
      otherCost: r.otherCost,
      items: r.items.map(toIngredient),
    })),
    packaging: sizes.map((s) => ({
      sizeId: s.id,
      items: s.packaging.map(toIngredient),
    })),
  };
}
