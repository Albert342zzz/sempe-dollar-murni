"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { autoPushBooks } from "@/lib/book-sheets-sync";
import { prisma } from "@/lib/prisma";
import { anyCase } from "@/lib/database-provider";
import { isAdmin } from "@/lib/require-admin";
import { logPrices } from "@/lib/price-log";
import { parsePricePaste } from "@/lib/price-paste";
import { cleanTierName, GENERAL_TIER_LABEL } from "@/lib/price-tiers";

export type ActionState = { ok: boolean; error?: string };

const MAX_PRICE = 2_000_000_000; // fits a Postgres integer

export async function updateFlavorPrices(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  if (!(await isAdmin())) return { ok: false, error: "Tidak diizinkan." };

  try {
    await prisma.$transaction(
      async (tx) => {
        // Locked, so two saves can't mix and the history has the right old price.
        await tx.$queryRaw`SELECT id FROM "FlavorPrice" ORDER BY id FOR UPDATE`;
        const before = await tx.flavorPrice.findMany();
        const after = before.map((fp) => {
          const field = formData.get(`price_${fp.flavorId}_${fp.sizeId}`);
          const price = field === null ? NaN : Math.round(Number(field)); // not on the form: leave it
          return Number.isFinite(price) && price >= 0 && price <= MAX_PRICE ? { ...fp, price } : fp;
        });
        const byPrice = new Map<number, number[]>();
        after.forEach((fp, i) => {
          if (fp.price !== before[i].price) byPrice.set(fp.price, [...(byPrice.get(fp.price) ?? []), fp.id]);
        });
        for (const [price, ids] of byPrice) await tx.flavorPrice.updateMany({ where: { id: { in: ids } }, data: { price } });
        await logPrices(tx, "UMUM", GENERAL_TIER_LABEL, before, after);
      },
      { timeout: 20_000 }
    );
  } catch (e) {
    console.error("[prices]", e);
    return { ok: false, error: "Gagal menyimpan. Coba lagi." };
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
    where: { name: anyCase(name), NOT: exceptId ? { id: exceptId } : undefined },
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
    await prisma.$transaction(async (tx) => {
      const tier = await tx.priceTier.findUnique({ where: { id: Number(id) }, include: { prices: true } });
      if (!tier) return;
      await tx.priceTier.delete({ where: { id: tier.id } });
      await logPrices(tx, "GOLONGAN", tier.name, tier.prices, []);
    });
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
      const found = await tx.$queryRaw<{ name: string }[]>`SELECT name FROM "PriceTier" WHERE id = ${id} FOR UPDATE`;
      if (found.length === 0) throw new Error("price tier not found");
      const before = await tx.tierPrice.findMany({ where: { tierId: id } });
      const after = rows.map((p) => ({ tierId: id, flavorId: String(p.flavorId), sizeId: Number(p.sizeId), price: p.price }));
      await tx.tierPrice.deleteMany({ where: { tierId: id } });
      await tx.tierPrice.createMany({ data: after });
      await logPrices(tx, "GOLONGAN", found[0].name, before, after);
    });
  } catch (e) {
    console.error("[tier prices]", e);
    return { ok: false, error: "Gagal menyimpan. Pastikan golongan, rasa dan ukurannya masih ada." };
  }
  revalidatePrices();
  return { ok: true };
}

// A whole price list pasted as text (lib/price-paste.ts). Only the prices in
// the text change; sizes and groups that don't exist yet are added.
export async function savePricePaste(text: string): Promise<ActionState> {
  if (!(await isAdmin())) return { ok: false, error: "Tidak diizinkan." };
  try {
    const error = await prisma.$transaction(
      async (tx) => {
        // Locked, so two saves can't mix and the history has the right old price.
        await tx.$queryRaw`SELECT id FROM "FlavorPrice" ORDER BY id FOR UPDATE`;
        const [flavors, sizes] = await Promise.all([tx.flavor.findMany(), tx.size.findMany()]);
        const { lists, newSizes, problems } = parsePricePaste(String(text ?? ""), flavors, sizes);
        if (problems.length) return problems[0];
        if (!lists.length) return "Belum ada harga yang ditempel.";

        const sizeIds = new Map(sizes.map((s) => [s.label, s.id]));
        for (const label of newSizes) {
          const own = lists.flatMap((l) => l.prices).filter((p) => p.sizeLabel === label).map((p) => p.price);
          // The default price also puts the size in its place in the lists.
          const size = await tx.size.create({ data: { label, price: own.length ? Math.min(...own) : 0 } });
          sizeIds.set(label, size.id);
          // The Produk page changes prices that exist, so every flavor gets a row.
          await tx.flavorPrice.createMany({ data: flavors.map((f) => ({ flavorId: f.id, sizeId: size.id, price: 0 })) });
        }

        for (const list of lists) {
          const rows = list.prices.map((p) => ({ flavorId: p.flavorId, sizeId: sizeIds.get(p.sizeLabel)!, price: p.price }));
          const pasted = new Set(rows.map((r) => `${r.flavorId}|${r.sizeId}`));
          const inPaste = (r: { flavorId: string; sizeId: number }) => pasted.has(`${r.flavorId}|${r.sizeId}`);
          if (list.name === null) {
            const before = (await tx.flavorPrice.findMany()).filter(inPaste);
            await tx.flavorPrice.deleteMany({ where: { id: { in: before.map((r) => r.id) } } });
            await tx.flavorPrice.createMany({ data: rows });
            await logPrices(tx, "UMUM", GENERAL_TIER_LABEL, before, rows);
            continue;
          }
          const found = await tx.priceTier.findFirst({ where: { name: anyCase(list.name) } });
          const last = found ? null : await tx.priceTier.aggregate({ _max: { sortOrder: true } });
          const tier = found ?? (await tx.priceTier.create({ data: { name: list.name, sortOrder: (last?._max.sortOrder ?? 0) + 1 } }));
          await tx.$queryRaw`SELECT id FROM "PriceTier" WHERE id = ${tier.id} FOR UPDATE`;
          const before = (await tx.tierPrice.findMany({ where: { tierId: tier.id } })).filter(inPaste);
          await tx.tierPrice.deleteMany({ where: { id: { in: before.map((r) => r.id) } } });
          await tx.tierPrice.createMany({ data: rows.map((r) => ({ tierId: tier.id, ...r })) });
          await logPrices(tx, "GOLONGAN", tier.name, before, rows);
        }
        return null;
      },
      { timeout: 20_000 }
    );
    if (error) return { ok: false, error };
  } catch (e) {
    console.error("[price paste]", e);
    return { ok: false, error: "Gagal menyimpan. Coba lagi." };
  }
  revalidatePrices();
  return { ok: true };
}
