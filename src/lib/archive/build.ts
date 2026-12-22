// Turns the blocks read from a workbook into one ArchiveRow per month. Pure.
//
// Field names used in a mapping file:
//   books block       "sales", "cost.<key>" (keys: COST_KEYS in types.ts)
//   sizes block       per-size columns (sizes: …)
//   production block  "materialKg", "batches", "weightKg", "stock" + per-size columns

import { lookupSize } from "@/lib/sales-codes";
import type { BlockResult } from "@/lib/archive/blocks";
import { COST_KEYS, ymKey, type ArchiveRow, type CostKey } from "@/lib/archive/types";

export type ArchiveBlocks = { books?: BlockResult; sizes?: BlockResult; production?: BlockResult };

// A workbook's size header ("1/2kg") as the web's size label ("500gr"): first
// the mapping file's aliases, then the known size codes; otherwise unchanged.
export function sizeLabel(header: string, aliases: Record<string, string>): string {
  const alias = Object.entries(aliases).find(([k]) => k.trim().toLowerCase() === header.trim().toLowerCase())?.[1];
  const name = alias ?? header;
  return lookupSize(name)?.label ?? name.trim();
}

// Pieces are whole numbers; a stray decimal in a cell is a typing slip.
function renameSizes(sizes: Record<string, number>, aliases: Record<string, string>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(sizes)) {
    const label = sizeLabel(k, aliases);
    const qty = Math.round(v);
    if (qty) out[label] = (out[label] ?? 0) + qty;
  }
  return out;
}

const has = (o: object) => Object.keys(o).length > 0;

export function buildArchive(
  blocks: ArchiveBlocks,
  opts: { sizeAliases?: Record<string, string>; before: { year: number; month: number } },
): ArchiveRow[] {
  const aliases = opts.sizeAliases ?? {};
  const cutoff = opts.before.year * 12 + opts.before.month - 1;
  const rows = new Map<string, ArchiveRow>();
  const rowFor = (year: number, month: number) => {
    const key = ymKey(year, month);
    let r = rows.get(key);
    if (!r) rows.set(key, (r = { year, month }));
    return r;
  };
  const inRange = (y: number, m: number) => y * 12 + m - 1 < cutoff;

  for (const b of blocks.books?.rows ?? []) {
    if (!inRange(b.year, b.month)) continue;
    const r = rowFor(b.year, b.month);
    if (b.fields.sales !== undefined) r.sales = Math.round(b.fields.sales);
    const costs: Partial<Record<CostKey, number>> = {};
    for (const k of COST_KEYS) {
      const v = b.fields[`cost.${k}`];
      if (v) costs[k] = Math.round(v);
    }
    if (has(costs)) r.costs = costs;
  }

  for (const b of blocks.sizes?.rows ?? []) {
    if (!inRange(b.year, b.month)) continue;
    const sizes = renameSizes(b.sizes, aliases);
    if (has(sizes)) rowFor(b.year, b.month).sizeQty = sizes;
  }

  for (const b of blocks.production?.rows ?? []) {
    if (!inRange(b.year, b.month)) continue;
    const bySize = renameSizes(b.sizes, aliases);
    const p = { ...pick(b.fields, ["materialKg", "batches", "weightKg", "stock"]), bySize };
    if (has(bySize) || Object.keys(p).length > 1) rowFor(b.year, b.month).production = p;
  }

  return [...rows.values()].sort((a, b) => a.year - b.year || a.month - b.month);
}

function pick(fields: Record<string, number>, keys: string[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const k of keys) if (fields[k] !== undefined) out[k] = fields[k];
  return out;
}
