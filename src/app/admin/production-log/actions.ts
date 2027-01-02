"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { autoPushBooks } from "@/lib/book-sheets-sync";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { isAdmin } from "@/lib/require-admin";
import { saveOnce } from "@/lib/save-once";
import { formatDay, formatQty, isIsoDate, replayMovements, toMovement, todayWib } from "@/lib/materials";
import { batchUsage, checkBatches, formatBatches, packagingUse, type StockMaterial } from "@/lib/production";
import { loadSharedCosts } from "@/lib/hpp-data";
import { sharedPerBatch } from "@/lib/hpp";
import { checkPacked, estimateOutput, leftoverRows, packedKg, validKg, type Packed } from "@/lib/packing";

export type ProductionResult = { ok: boolean; error?: string };

export type ProductionInput = {
  id?: number; // set when editing
  date: string;
  flavorId: string;
  batches: number; // "jumlah resep"
  // What came out, as counted by the owner; never derived from the recipe.
  packed: Packed[];
  leftoverKg: number; // new "sisa", too little to pack
  leftoverUsedKg: number; // old "sisa" packed along with this run
  outputKg: number | null; // weighed; null = estimate it from the packages
  note?: string;
  requestKey?: string; // new ones: the same for every try (lib/save-once.ts)
};

const DENIED: ProductionResult = { ok: false, error: "Tidak diizinkan." };

// Thrown inside the transaction to roll back with a message for the admin.
class UserError extends Error {}

function revalidate() {
  revalidatePath("/admin/production-log");
  revalidatePath("/admin/materials", "layout");
  revalidatePath("/admin/recipes");
  revalidatePath("/admin/shopping");
  revalidatePath("/admin/season");
  revalidatePath("/admin/stock");
  revalidatePath("/admin/profit");
  revalidatePath("/admin");
  // Keep the Google Sheets copies in step.
  after(() => autoPushBooks("KEUANGAN", "HPP"));
}

export async function saveProduction(input: ProductionInput): Promise<ProductionResult> {
  if (!(await isAdmin())) return DENIED;
  const date = String(input.date ?? "");
  const batches = Number(input.batches);
  const note = String(input.note ?? "").trim().slice(0, 200);
  if (!isIsoDate(date)) return { ok: false, error: "Tanggal tidak valid." };
  if (date > todayWib()) return { ok: false, error: "Tanggal produksi tidak boleh di masa depan." };
  const batchError = checkBatches(batches);
  if (batchError) return { ok: false, error: batchError };
  const packed = checkPacked(input.packed);
  if (typeof packed === "string") return { ok: false, error: packed };
  const { leftoverKg, leftoverUsedKg, outputKg: weighed } = input;
  if (!validKg(leftoverKg) || !validKg(leftoverUsedKg)) return { ok: false, error: "Berat sisa tidak valid." };
  if (weighed !== null && !(Number.isFinite(weighed) && weighed >= 0 && weighed <= 1_000_000)) return { ok: false, error: "Berat hasil tidak valid." };
  if (!packed.length && !leftoverKg && weighed === null) return { ok: false, error: "Isi hasil kemasan atau sisanya dulu." };

  const [flavor, sizes, sharedCosts] = await Promise.all([
    prisma.flavor.findUnique({ where: { id: String(input.flavorId) }, select: { id: true, name: true, recipe: { include: { items: true } } } }),
    prisma.size.findMany({ select: { id: true, label: true, netGrams: true, packaging: { orderBy: { id: "asc" } } } }),
    loadSharedCosts(),
  ]);
  if (!flavor) return { ok: false, error: "Rasa tidak ditemukan." };
  if (packed.some((p) => !sizes.some((s) => s.id === p.sizeId))) return { ok: false, error: "Ukuran tidak ditemukan. Muat ulang halaman." };
  // Without a recipe the run is still recorded; only no materials are taken.
  const recipe = flavor.recipe;
  const plain = (i: { materialId: number; qty: Prisma.Decimal; unit: string }) => ({ materialId: i.materialId, qty: Number(i.qty), unit: i.unit });
  const items = (recipe?.items ?? []).map(plain);
  const packaging = new Map(sizes.map((s) => [s.id, s.packaging.map(plain)]));
  const outputKg = weighed ?? estimateOutput(packedKg(packed, sizes).kg, leftoverKg, leftoverUsedKg);
  const editId = input.id ? Number(input.id) : null;

  try {
    const content = [date, flavor.id, batches, packed, leftoverKg, leftoverUsedKg, weighed, note];
    // An edit replaces the whole run, so sending it twice changes nothing.
    const saved = await saveOnce(
      { key: editId ? undefined : input.requestKey, action: "saveProduction", content },
      async (tx) => {
        const old = editId
          ? await tx.production.findUnique({ where: { id: editId }, include: { movements: { select: { materialId: true } } } })
          : null;
        if (editId && !old) throw new UserError("Catatan produksi sudah tidak ada. Muat ulang halaman.");

        // Lock every material this run touches (old and new), in id order.
        const ids = [...new Set([...[...items, ...packed.flatMap((p) => packaging.get(p.sizeId) ?? [])].map((i) => i.materialId), ...(old?.movements.map((m) => m.materialId) ?? [])])].sort(
          (a, b) => a - b
        );
        if (ids.length) await tx.$queryRaw`SELECT id FROM "Material" WHERE id IN (${Prisma.join(ids)}) ORDER BY id FOR UPDATE`;
        if (old) {
          await tx.materialMovement.deleteMany({ where: { productionId: old.id } });
          await tx.productMovement.deleteMany({ where: { productionId: old.id } });
          await tx.leftoverMovement.deleteMany({ where: { productionId: old.id } });
        }

        // Stock and average price as of the production date.
        const materials = await tx.material.findMany({ where: { id: { in: ids } }, include: { movements: true } });
        const stock = new Map<number, StockMaterial>(
          materials.map((m) => {
            const upToDate = m.movements.map(toMovement).filter((mv) => mv.date <= date);
            const { stock, avgPrice, countedSince } = replayMovements(upToDate);
            return [m.id, { id: m.id, name: m.name, unit: m.unit, stock, avgPrice, pack: null, pieceGrams: m.pieceGrams === null ? null : Number(m.pieceGrams), countedSince }];
          })
        );
        const usage = batchUsage(items, batches, stock);
        if (usage.problems.length) throw new UserError(usage.problems[0]);
        // Not part of materialCost: the HPP adds packaging per size itself.
        const wrapping = packagingUse(packed, packaging, stock, date);

        const data = {
          date: new Date(`${date}T00:00:00Z`),
          flavorId: flavor.id,
          flavorName: flavor.name,
          batches,
          outputKg,
          materialCost: usage.materialCost,
          costComplete: items.length > 0 && usage.costComplete,
          otherCost: Math.round(((recipe?.otherCost ?? 0) + sharedPerBatch(sharedCosts)) * batches),
          note,
        };
        const run = old ? await tx.production.update({ where: { id: old.id }, data }) : await tx.production.create({ data });
        const take = (rows: typeof usage.rows, why: string) =>
          rows.filter((r) => r.qty > 0).map((r) => ({ materialId: r.materialId, type: "PAKAI" as const, date: data.date, qty: r.qty, note: why, productionId: run.id }));
        await tx.materialMovement.createMany({
          data: [...take(usage.rows, `Produksi ${flavor.name} ${formatBatches(batches)}× resep`), ...take(wrapping.rows, `Kemasan produksi ${flavor.name}`)],
        });
        await tx.productMovement.createMany({
          data: packed.map((p) => ({ date: data.date, flavorId: flavor.id, sizeId: p.sizeId, type: "MASUK" as const, qty: p.qty, note: "Hasil produksi", productionId: run.id })),
        });
        await tx.leftoverMovement.createMany({
          data: leftoverRows(leftoverUsedKg, leftoverKg).map((qtyKg) => ({ date: data.date, flavorId: flavor.id, qtyKg, productionId: run.id })),
        });

        // Ingredients may never go below zero, also not on later dates.
        const short: string[] = [];
        for (const m of materials.filter((m) => items.some((i) => i.materialId === m.id))) {
          const rows = await tx.materialMovement.findMany({ where: { materialId: m.id } });
          const { history, negativeOn } = replayMovements(rows.map(toMovement));
          if (!negativeOn) continue;
          const lowest = Math.min(...history.map((h) => h.balance));
          short.push(`${m.name} kurang ${formatQty(-lowest)} ${m.unit} (pada ${formatDay(negativeOn)})`);
        }
        if (short.length) {
          throw new UserError(`Stok tidak cukup: ${short.join("; ")}. Catat pembelian atau stok opname dulu.`);
        }
      },
      { timeout: 20_000 }
    );
    if (!saved.ok) return saved;
  } catch (e) {
    if (e instanceof UserError) return { ok: false, error: e.message };
    console.error("[production]", e);
    return { ok: false, error: "Gagal menyimpan. Coba lagi." };
  }
  revalidate();
  return { ok: true };
}

// Removing a run puts its materials and packaging back into stock and takes its packages and
// leftover out again.
export async function deleteProduction(id: number): Promise<ProductionResult> {
  if (!(await isAdmin())) return DENIED;
  try {
    const removed = await prisma.production.deleteMany({ where: { id: Number(id) } });
    if (removed.count === 0) return { ok: false, error: "Catatan produksi sudah tidak ada." };
  } catch (e) {
    console.error("[production]", e);
    return { ok: false, error: "Gagal menghapus. Coba lagi." };
  }
  revalidate();
  return { ok: true };
}
