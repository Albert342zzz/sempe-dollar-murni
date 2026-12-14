"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { autoPushBooks } from "@/lib/book-sheets-sync";
import { prisma } from "@/lib/prisma";
import { isAdmin } from "@/lib/require-admin";
import { cleanTierName, GENERAL_TIER_LABEL } from "@/lib/price-tiers";

export type ActionState = { ok: boolean; error?: string };

export async function updateFlavorPrices(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  if (!(await isAdmin())) return { ok: false, error: "Tidak diizinkan." };

  const flavorPrices = await prisma.flavorPrice.findMany();
  for (const fp of flavorPrices) {
    const price = Number(formData.get(`price_${fp.flavorId}_${fp.sizeId}`));
    if (Number.isFinite(price) && price >= 0) {
      await prisma.flavorPrice.update({
        where: { id: fp.id },
        data: { price: Math.round(price) },
      });
    }
  }

  revalidatePrices();
  return { ok: true };
}

export async function createFlavor(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  if (!(await isAdmin())) return { ok: false, error: "Tidak diizinkan." };

  const id = String(formData.get("id") ?? "")
    .trim()
    .toLowerCase();
  const name = String(formData.get("name") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  const accent = String(formData.get("accent") ?? "#8c5a3c");
  const image =
    String(formData.get("image") ?? "").trim() || "/images/product3.png";

  if (!id || !name) return { ok: false, error: "ID dan nama wajib diisi." };
  if (!/^[a-z0-9-]+$/.test(id)) {
    return {
      ok: false,
      error: "ID hanya boleh huruf kecil, angka, dan tanda strip.",
    };
  }

  const exists = await prisma.flavor.findUnique({ where: { id } });
  if (exists) return { ok: false, error: `Rasa dengan ID "${id}" sudah ada.` };

  await prisma.flavor.create({
    data: { id, name, description, accent, image },
  });

  // Seed initial prices for every size (uses each size's default price).
  const sizes = await prisma.size.findMany();
  await prisma.flavorPrice.createMany({
    data: sizes.map((s) => ({ flavorId: id, sizeId: s.id, price: s.price })),
  });

  revalidatePath("/admin/products");
  return { ok: true };
}

export async function updateFlavor(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  if (!(await isAdmin())) return { ok: false, error: "Tidak diizinkan." };

  const id = String(formData.get("id") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  const accent = String(formData.get("accent") ?? "#8c5a3c");

  if (!name) return { ok: false, error: "Nama wajib diisi." };

  await prisma.flavor.update({
    where: { id },
    data: { name, description, accent },
  });

  revalidatePath("/admin/products");
  return { ok: true };
}

export async function deleteFlavor(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  if (!(await isAdmin())) return { ok: false, error: "Tidak diizinkan." };

  const id = String(formData.get("id") ?? "");

  const usedInOrders = await prisma.orderItem.count({
    where: { flavorId: id },
  });
  if (usedInOrders > 0) {
    return {
      ok: false,
      error: "Tidak bisa dihapus: rasa ini ada di riwayat pesanan.",
    };
  }

  await prisma.flavor.delete({ where: { id } });

  revalidatePath("/admin/products");
  return { ok: true };
}

// ---- price groups ("golongan harga") ---------------------------------------

export type TierPriceInput = { flavorId: string; sizeId: number; price: number };

const MAX_PRICE = 2_000_000_000; // fits a Postgres integer

function revalidatePrices() {
  revalidatePath("/admin/products");
  revalidatePath("/admin/recipes");
  revalidatePath("/admin/sales", "layout");
  // Keep the Google Sheets copies in step.
  after(() => autoPushBooks("HPP"));
}

async function tierNameError(name: string, exceptId?: number): Promise<string | null> {
  if (!name) return "Isi nama golongan.";
  if (name.toLowerCase() === GENERAL_TIER_LABEL.toLowerCase() || /^eceran$/i.test(name)) {
    return `"${name}" sudah dipakai untuk harga umum.`;
  }
  const clash = await prisma.priceTier.findFirst({
    where: { name: { equals: name, mode: "insensitive" }, NOT: exceptId ? { id: exceptId } : undefined },
    select: { id: true },
  });
  return clash ? `Golongan "${name}" sudah ada.` : null;
}

export async function createPriceTier(rawName: string): Promise<ActionState & { id?: number }> {
  if (!(await isAdmin())) return { ok: false, error: "Tidak diizinkan." };
  const name = cleanTierName(String(rawName ?? ""));
  const error = await tierNameError(name);
  if (error) return { ok: false, error };
  try {
    const last = await prisma.priceTier.aggregate({ _max: { sortOrder: true } });
    const tier = await prisma.priceTier.create({
      data: { name, sortOrder: (last._max.sortOrder ?? 0) + 1 },
    });
    revalidatePrices();
    return { ok: true, id: tier.id };
  } catch (e) {
    console.error("[price tiers]", e);
    return { ok: false, error: "Gagal menyimpan. Coba lagi." };
  }
}

export async function renamePriceTier(id: number, rawName: string): Promise<ActionState> {
  if (!(await isAdmin())) return { ok: false, error: "Tidak diizinkan." };
  const name = cleanTierName(String(rawName ?? ""));
  const error = await tierNameError(name, Number(id));
  if (error) return { ok: false, error };
  try {
    await prisma.priceTier.update({ where: { id: Number(id) }, data: { name } });
  } catch (e) {
    console.error("[price tiers]", e);
    return { ok: false, error: "Golongan sudah tidak ada. Muat ulang halaman." };
  }
  revalidatePrices();
  return { ok: true };
}

// Shops in the group go back to the general price list.
export async function deletePriceTier(id: number): Promise<ActionState> {
  if (!(await isAdmin())) return { ok: false, error: "Tidak diizinkan." };
  try {
    await prisma.priceTier.deleteMany({ where: { id: Number(id) } });
  } catch (e) {
    console.error("[price tiers]", e);
    return { ok: false, error: "Gagal menghapus. Coba lagi." };
  }
  revalidatePrices();
  return { ok: true };
}

// Replaces the group's whole price list; a product left out falls back to the
// general price.
export async function saveTierPrices(tierId: number, prices: TierPriceInput[]): Promise<ActionState> {
  if (!(await isAdmin())) return { ok: false, error: "Tidak diizinkan." };
  const id = Number(tierId);
  const list = Array.isArray(prices) ? prices : [];
  if (list.length > 2000) return { ok: false, error: "Terlalu banyak harga." };
  for (const p of list) {
    if (!Number.isInteger(p.price) || p.price < 0 || p.price > MAX_PRICE) {
      return { ok: false, error: "Ada harga yang tidak valid." };
    }
  }
  const seen = new Set<string>();
  const rows = list.filter((p) => {
    const k = `${p.flavorId}|${p.sizeId}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  try {
    await prisma.$transaction(async (tx) => {
      // Locks the group, so two saves can't interleave.
      const found = await tx.$queryRaw<{ id: number }[]>`SELECT id FROM "PriceTier" WHERE id = ${id} FOR UPDATE`;
      if (found.length === 0) throw new Error("price tier not found");
      await tx.tierPrice.deleteMany({ where: { tierId: id } });
      await tx.tierPrice.createMany({
        data: rows.map((p) => ({ tierId: id, flavorId: String(p.flavorId), sizeId: Number(p.sizeId), price: p.price })),
      });
    });
  } catch (e) {
    console.error("[tier prices]", e);
    return { ok: false, error: "Gagal menyimpan. Pastikan golongan, rasa dan ukurannya masih ada." };
  }
  revalidatePrices();
  return { ok: true };
}
