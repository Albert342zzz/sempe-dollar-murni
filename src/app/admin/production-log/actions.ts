"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { autoPushBooks } from "@/lib/book-sheets-sync";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { isAdmin } from "@/lib/require-admin";
import { formatDay, formatQty, isIsoDate, replayMovements, toMovement, todayWib } from "@/lib/materials";
import { batchUsage, checkBatches, formatBatches, type StockMaterial } from "@/lib/production";

export type ProductionResult = { ok: boolean; error?: string };

export type ProductionInput = {
  id?: number; // set when editing
  date: string;
  flavorId: string;
  batches: number; // "jumlah resep"
  outputKg: number;
  note?: string;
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
  revalidatePath("/admin");
  // Keep the Google Sheets copies in step.
  after(() => autoPushBooks("KEUANGAN", "HPP"));
}

export async function saveProduction(input: ProductionInput): Promise<ProductionResult> {
  if (!(await isAdmin())) return DENIED;
  const date = String(input.date ?? "");
  const batches = Number(input.batches);
  const outputKg = Number(input.outputKg);
  const note = String(input.note ?? "").trim().slice(0, 200);
  if (!isIsoDate(date)) return { ok: false, error: "Tanggal tidak valid." };
  if (date > todayWib()) return { ok: false, error: "Tanggal produksi tidak boleh di masa depan." };
  const batchError = checkBatches(batches);
  if (batchError) return { ok: false, error: batchError };
  if (!Number.isFinite(outputKg) || outputKg < 0 || outputKg > 1_000_000) return { ok: false, error: "Hasil produksi tidak valid." };

  const recipe = await prisma.recipe.findUnique({
    where: { flavorId: String(input.flavorId) },
    include: { items: true, flavor: { select: { name: true } } },
  });
  if (!recipe || recipe.items.length === 0) {
    return { ok: false, error: "Resep rasa ini belum diisi. Lengkapi dulu di menu Resep & HPP." };
  }
  const editId = input.id ? Number(input.id) : null;

  try {
    await prisma.$transaction(
      async (tx) => {
        const old = editId
          ? await tx.production.findUnique({ where: { id: editId }, include: { movements: { select: { materialId: true } } } })
          : null;
        if (editId && !old) throw new UserError("Catatan produksi sudah tidak ada. Muat ulang halaman.");

        // Lock every material this run touches (old and new), in id order.
        const ids = [...new Set([...recipe.items.map((i) => i.materialId), ...(old?.movements.map((m) => m.materialId) ?? [])])].sort(
          (a, b) => a - b
        );
        await tx.$queryRaw`SELECT id FROM "Material" WHERE id IN (${Prisma.join(ids)}) ORDER BY id FOR UPDATE`;
        if (old) await tx.materialMovement.deleteMany({ where: { productionId: old.id } });

        // Stock and average price as of the production date.
        const materials = await tx.material.findMany({ where: { id: { in: ids } }, include: { movements: true } });
        const stock = new Map<number, StockMaterial>(
          materials.map((m) => {
            const upToDate = m.movements.map(toMovement).filter((mv) => mv.date <= date);
            const state = replayMovements(upToDate);
            return [m.id, { id: m.id, name: m.name, unit: m.unit, stock: state.stock, avgPrice: state.avgPrice, pack: null }];
          })
        );
        const items = recipe.items.map((i) => ({ materialId: i.materialId, qty: Number(i.qty), unit: i.unit }));
        const usage = batchUsage(items, batches, stock);
        if (usage.problems.length) throw new UserError(usage.problems[0]);

        const data = {
          date: new Date(`${date}T00:00:00Z`),
          flavorId: recipe.flavorId,
          flavorName: recipe.flavor.name,
          batches,
          outputKg,
          materialCost: usage.materialCost,
          costComplete: usage.costComplete,
          otherCost: Math.round(recipe.otherCost * batches),
          note,
        };
        const run = old ? await tx.production.update({ where: { id: old.id }, data }) : await tx.production.create({ data });
        await tx.materialMovement.createMany({
          data: usage.rows
            .filter((r) => r.qty > 0)
            .map((r) => ({
              materialId: r.materialId,
              type: "PAKAI" as const,
              date: data.date,
              qty: r.qty,
              note: `Produksi ${recipe.flavor.name} ${formatBatches(batches)}× resep`,
              productionId: run.id,
            })),
        });

        // The ledger may never go below zero, also not on later dates.
        const short: string[] = [];
        for (const m of materials) {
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
  } catch (e) {
    if (e instanceof UserError) return { ok: false, error: e.message };
    console.error("[production]", e);
    return { ok: false, error: "Gagal menyimpan. Coba lagi." };
  }
  revalidate();
  return { ok: true };
}

// Removing a run puts its materials back into stock.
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
