// What came out of a production run or a repack: packages per size, and the
// rest that was too little to pack ("sisa"). Pure, shared by forms and server.
//
// Nothing here says what a recipe or a carton SHOULD give: the same recipe
// comes out differently every time and a 3 kg carton is not exactly 3 kg. The
// owner types what was counted; weights are only estimates to show.

import { netKg, type SizeInfo } from "@/lib/hpp";

export type Packed = { sizeId: number; qty: number };
export type LeftoverRow = { flavorId: string; date: string; qtyKg: number; productionId: number | null };

export const MAX_PACKS = 1_000_000;
export const MAX_LEFTOVER_KG = 10_000;

export const round3 = (n: number) => Math.round(n * 1000) / 1000;

// About how much the packages weigh, from their labels. `unknown`: a size
// without a weight in its label was left out.
export function packedKg(packed: Packed[], sizes: SizeInfo[]): { kg: number; unknown: boolean } {
  const weight = new Map(sizes.map((s) => [s.id, netKg(s)]));
  let kg = 0;
  let unknown = false;
  for (const p of packed) {
    const w = weight.get(p.sizeId) ?? null;
    if (w === null) unknown = true;
    else kg += w * p.qty;
  }
  return { kg: round3(kg), unknown };
}

// About how much a run itself made: what was packed or kept, minus the old
// leftover that was packed along with it.
export const estimateOutput = (packs: number, leftover: number, leftoverUsed: number) => Math.max(0, round3(packs + leftover - leftoverUsed));

// The leftover of a flavor at the end of `until`, without one run (the one
// being edited).
export function leftoverAt(rows: LeftoverRow[], flavorId: string, until: string, withoutRun: number | null = null): number {
  return round3(
    rows.reduce((s, r) => (r.flavorId === flavorId && r.date <= until && (withoutRun === null || r.productionId !== withoutRun) ? s + r.qtyKg : s), 0),
  );
}

// "1,5" or "1.5" -> 1.5; empty -> 0; anything else -> null.
export function parseKg(text: string): number | null {
  const t = text.trim().replace(",", ".");
  if (t === "") return 0;
  return /^\d*\.?\d+$|^\d+\.$/.test(t) ? round3(Number(t)) : null;
}

// "11 × 3kg, 4 × 250gr"
export const packedText = (packed: { label: string; qty: number }[]) => packed.map((p) => `${p.qty.toLocaleString("id-ID")} × ${p.label}`).join(", ");

// Rows with a quantity, or an error message. A size may appear once.
export function checkPacked(input: unknown): Packed[] | string {
  const rows = (Array.isArray(input) ? input : []).map((p) => ({ sizeId: Number(p?.sizeId), qty: Number(p?.qty) })).filter((p) => p.qty !== 0);
  for (const p of rows) {
    if (!Number.isInteger(p.sizeId) || !Number.isInteger(p.qty) || p.qty < 0 || p.qty > MAX_PACKS) return "Jumlah kemasan tidak valid.";
  }
  if (new Set(rows.map((p) => p.sizeId)).size !== rows.length) return "Ada ukuran yang dobel.";
  return rows;
}

export const validKg = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= MAX_LEFTOVER_KG;

// The ledger rows for "used the old leftover, kept a new one".
export function leftoverRows(used: number, kept: number): number[] {
  return [-round3(used), round3(kept)].filter((q) => q !== 0);
}
