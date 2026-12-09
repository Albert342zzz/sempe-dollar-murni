// Production runs: how much of each material a run of N recipes ("3x resep")
// takes out of stock. Pure, shared by the form preview and the server.

import { convertQty, type Ingredient } from "@/lib/hpp";
import type { Pack } from "@/lib/materials";

export type StockMaterial = {
  id: number;
  name: string;
  unit: string;
  stock: number;
  avgPrice: number | null; // per unit
  pack: Pack | null;
};

export type UsageRow = {
  materialId: number;
  name: string;
  unit: string;
  pack: Pack | null;
  qty: number; // used, in the material's unit
  available: number; // stock before this run
  after: number; // stock after this run
  cost: number | null; // null when the material has no price yet
};

export const MAX_BATCHES = 1000;

const round3 = (n: number) => Math.round(n * 1000) / 1000;

// `giveBack`: what the run being edited already took (it is returned first).
export function batchUsage(
  items: Ingredient[],
  batches: number,
  materials: Map<number, StockMaterial>,
  giveBack: Map<number, number> = new Map()
): { rows: UsageRow[]; problems: string[]; materialCost: number; costComplete: boolean } {
  const rows: UsageRow[] = [];
  const problems: string[] = [];
  let materialCost = 0;
  let costComplete = true;
  for (const item of items) {
    const m = materials.get(item.materialId);
    if (!m) {
      problems.push("Ada bahan resep yang sudah tidak ada.");
      continue;
    }
    const perBatch = convertQty(item.qty, item.unit, m.unit);
    if (perBatch === null) {
      problems.push(`Satuan ${m.name} di resep (${item.unit}) tidak cocok dengan stoknya (${m.unit}).`);
      continue;
    }
    const qty = round3(perBatch * batches);
    const available = round3(m.stock + (giveBack.get(m.id) ?? 0));
    const cost = m.avgPrice === null ? null : qty * m.avgPrice;
    if (cost === null) costComplete = false;
    else materialCost += cost;
    rows.push({ materialId: m.id, name: m.name, unit: m.unit, pack: m.pack, qty, available, after: round3(available - qty), cost });
  }
  return { rows, problems, materialCost: Math.round(materialCost), costComplete };
}

export const shortages = (rows: UsageRow[]) => rows.filter((r) => r.after < 0);

export function checkBatches(batches: number): string | null {
  if (!Number.isFinite(batches) || batches < 0.001) return "Jumlah resep harus lebih dari 0.";
  if (batches > MAX_BATCHES) return `Jumlah resep maksimal ${MAX_BATCHES}.`;
  if (Math.round(batches * 1000) !== batches * 1000) return "Jumlah resep maksimal 3 angka di belakang koma.";
  return null;
}

// "3", "1,5" for labels.
export const formatBatches = (n: number) => n.toLocaleString("id-ID", { maximumFractionDigits: 3 });
