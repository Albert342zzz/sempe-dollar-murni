"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { autoPushBooks } from "@/lib/book-sheets-sync";
import { prisma } from "@/lib/prisma";
import { isAdmin } from "@/lib/require-admin";
import { inStockUnit, isWeight, needsPieceWeight, unitsFor, type Ingredient } from "@/lib/hpp";
import { GAS_KEY, GAS_NAME, isGasName } from "@/lib/gas-cost";
import { isWageName } from "@/lib/wage-cost";
import type { Prisma } from "@/generated/prisma/client";

export type RecipeResult = { ok: boolean; error?: string };

export type RecipeInput = {
  yieldKg: number;
  otherCost: number;
  items: RecipeItemInput[];
};

// `pieceGrams`: the weight of one piece, typed next to an ingredient whose unit
// needs it (coconut per pcs, used in kg). It is kept with the material.
export type RecipeItemInput = Ingredient & { pieceGrams?: number | null };

const DENIED: RecipeResult = { ok: false, error: "Tidak diizinkan." };
const MAX_ITEMS = 50;
const MAX_QTY = 1_000_000;
const MAX_COST = 2_000_000_000; // fits a Postgres integer

function fail(e: unknown): RecipeResult {
  console.error("[recipes]", e);
  return { ok: false, error: "Gagal menyimpan. Coba lagi." };
}

function revalidate() {
  revalidatePath("/admin/recipes");
  revalidatePath("/admin/shopping");
  revalidatePath("/admin/stock");
  revalidatePath("/admin/profit");
  revalidatePath("/admin/production-log");
  revalidatePath("/admin/season");
  revalidatePath("/admin/materials", "layout");
  // Keep the Google Sheets copies in step.
  after(() => autoPushBooks("KEUANGAN", "HPP"));
}

const validQty = (n: unknown): n is number =>
  typeof n === "number" && Number.isFinite(n) && n >= 0.001 && n <= MAX_QTY;

const MAX_PIECE_GRAMS = 1_000_000;

// Items whose unit needs a weight per piece, with the weight that was typed.
async function savePieceWeights(tx: Prisma.TransactionClient, items: RecipeItemInput[]) {
  for (const i of items) {
    if (i.pieceGrams) await tx.material.update({ where: { id: i.materialId }, data: { pieceGrams: i.pieceGrams } });
  }
}

async function checkItems(items: RecipeItemInput[]): Promise<string | null> {
  if (!Array.isArray(items) || items.length > MAX_ITEMS) {
    return "Daftar bahan tidak valid.";
  }
  const ids = items.map((i) => i.materialId);
  if (!ids.every(Number.isInteger)) return "Pilih bahan di setiap baris.";
  if (new Set(ids).size !== ids.length) return "Ada bahan yang dipilih dua kali.";

  const materials = await prisma.material.findMany({
    where: { id: { in: ids } },
    select: { id: true, name: true, unit: true, pieceGrams: true },
  });
  const byId = new Map(materials.map((m) => [m.id, m]));
  for (const i of items) {
    const m = byId.get(i.materialId);
    if (!m) return "Pilih bahan di setiap baris.";
    if (!validQty(i.qty)) return `Jumlah ${m.name} harus lebih dari 0.`;
    const typed = i.pieceGrams ?? null;
    if (typed !== null && !(Number.isFinite(typed) && typed > 0 && typed <= MAX_PIECE_GRAMS)) return `Berat 1 ${isWeight(m.unit) ? "pcs" : m.unit} ${m.name} tidak valid.`;
    const measured = { unit: m.unit, pieceGrams: typed ?? (m.pieceGrams === null ? null : Number(m.pieceGrams)) };
    if (!unitsFor(measured).includes(String(i.unit))) return `Satuan ${m.name} tidak cocok.`;
    if (needsPieceWeight(i.unit, measured) && inStockUnit(1, i.unit, measured) === null) {
      return `Isi dulu berat 1 ${isWeight(m.unit) ? "pcs" : m.unit} ${m.name}.`;
    }
  }
  return null;
}

const toRow = (i: Ingredient) => ({
  materialId: i.materialId,
  qty: i.qty,
  unit: i.unit,
});

export async function saveRecipe(
  flavorId: string,
  input: RecipeInput
): Promise<RecipeResult> {
  if (!(await isAdmin())) return DENIED;
  if (!validQty(input.yieldKg)) {
    return { ok: false, error: "Hasil per adonan harus lebih dari 0." };
  }
  if (
    !Number.isInteger(input.otherCost) ||
    input.otherCost < 0 ||
    input.otherCost > MAX_COST
  ) {
    return { ok: false, error: "Biaya lain tidak valid." };
  }

  try {
    const error = await checkItems(input.items);
    if (error) return { ok: false, error };
    if (input.items.length === 0) {
      return { ok: false, error: "Isi minimal satu bahan." };
    }

    const values = { yieldKg: input.yieldKg, otherCost: input.otherCost };
    await prisma.$transaction(async (tx) => {
      await savePieceWeights(tx, input.items);
      // The upsert locks the recipe row, so concurrent saves can't interleave.
      const recipe = await tx.recipe.upsert({
        where: { flavorId },
        create: { flavorId, ...values },
        update: values,
      });
      await tx.recipeItem.deleteMany({ where: { recipeId: recipe.id } });
      await tx.recipeItem.createMany({
        data: input.items.map((i) => ({ recipeId: recipe.id, ...toRow(i) })),
      });
    });
  } catch (e) {
    return fail(e);
  }
  revalidate();
  return { ok: true };
}

export async function deleteRecipe(flavorId: string): Promise<RecipeResult> {
  if (!(await isAdmin())) return DENIED;
  try {
    await prisma.recipe.deleteMany({ where: { flavorId } });
  } catch (e) {
    return fail(e);
  }
  revalidate();
  return { ok: true };
}

const MAX_GRAMS = 100_000;

// Replaces the packaging of a size (an empty list clears it) and its net
// weight (null: use the weight in the label).
export async function savePackaging(
  sizeId: number,
  items: RecipeItemInput[],
  netGrams: number | null = null
): Promise<RecipeResult> {
  if (!(await isAdmin())) return DENIED;
  if (
    netGrams !== null &&
    (!Number.isInteger(netGrams) || netGrams < 1 || netGrams > MAX_GRAMS)
  ) {
    return { ok: false, error: "Berat isi harus angka bulat 1–100.000 gram." };
  }
  try {
    const error = await checkItems(items);
    if (error) return { ok: false, error };

    await prisma.$transaction(async (tx) => {
      await savePieceWeights(tx, items);
      await tx.size.update({ where: { id: sizeId }, data: { netGrams } });
      await tx.packagingItem.deleteMany({ where: { sizeId } });
      await tx.packagingItem.createMany({
        data: items.map((i) => ({ sizeId, ...toRow(i) })),
      });
    });
  } catch (e) {
    return fail(e);
  }
  revalidate();
  return { ok: true };
}

// ---- gas, wages, electricity: shared by every flavor -------------------------

export type SharedCostInput = { id?: number; name: string; amount: number; batches: number };

const validBatches = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n >= 0.1 && n <= 100_000;

// How many recipes one bottle of gas lasts. Its price comes from the cash book.
export async function saveGasBatches(batches: number): Promise<RecipeResult> {
  if (!(await isAdmin())) return DENIED;
  if (!validBatches(batches)) return { ok: false, error: "Jumlah resep tidak valid." };
  try {
    await prisma.sharedCost.upsert({
      where: { key: GAS_KEY },
      create: { key: GAS_KEY, name: GAS_NAME, amount: 0, batches },
      update: { batches },
    });
  } catch (e) {
    return fail(e);
  }
  revalidate();
  return { ok: true };
}

export async function saveSharedCost(input: SharedCostInput): Promise<RecipeResult> {
  if (!(await isAdmin())) return DENIED;
  const name = String(input.name ?? "").trim().replace(/\s+/g, " ");
  if (!name || name.length > 60) return { ok: false, error: "Isi nama biayanya, mis. Listrik." };
  if (isWageName(name)) return { ok: false, error: "Upah tidak diisi di sini. Hitungannya otomatis dari Absensi." };
  if (isGasName(name)) return { ok: false, error: "Gas punya bagian sendiri. Harganya otomatis dari pembelian gas terakhir." };
  if (!Number.isInteger(input.amount) || input.amount < 1 || input.amount > MAX_COST) return { ok: false, error: "Jumlah uang tidak valid." };
  if (!validBatches(input.batches)) return { ok: false, error: "Jumlah resep tidak valid." };
  try {
    const same = await prisma.sharedCost.findMany({ where: { key: null }, select: { id: true, name: true } });
    if (same.some((c) => c.id !== Number(input.id) && c.name.toLowerCase() === name.toLowerCase())) return { ok: false, error: `"${name}" sudah ada di daftar.` };
    const data = { name, amount: input.amount, batches: input.batches };
    if (input.id) await prisma.sharedCost.update({ where: { id: Number(input.id) }, data });
    else if (same.length >= 30) return { ok: false, error: "Terlalu banyak biaya." };
    else await prisma.sharedCost.create({ data });
  } catch (e) {
    return fail(e);
  }
  revalidate();
  return { ok: true };
}

export async function deleteSharedCost(id: number): Promise<RecipeResult> {
  if (!(await isAdmin())) return DENIED;
  try {
    await prisma.sharedCost.deleteMany({ where: { id: Number(id) } });
  } catch (e) {
    return fail(e);
  }
  revalidate();
  return { ok: true };
}
