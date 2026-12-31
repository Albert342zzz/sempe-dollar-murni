// The archive: monthly totals from the bookkeeping workbooks kept before the
// web books (see the ArchiveMonth model). Categories are the web's own
// generic names; the importer maps a workbook's columns onto them.

export const COST_KEYS = ["bahanBaku", "transportasi", "rumahTangga", "listrikAir", "rumah", "lainLain", "pribadi"] as const;
export type CostKey = (typeof COST_KEYS)[number];

export const COST_LABELS: Record<CostKey, string> = {
  bahanBaku: "Bahan baku",
  transportasi: "Transportasi",
  rumahTangga: "Rumah tangga",
  listrikAir: "Listrik & air",
  rumah: "Rumah",
  lainLain: "Lain-lain",
  pribadi: "Pribadi & keluarga",
};

export type ArchiveCosts = Partial<Record<CostKey, number>>;

export type ArchiveProduction = {
  materialKg?: number; // raw materials used (kg)
  batches?: number; // recipes made
  weightKg?: number; // total weight produced
  stock?: number;
  bySize: Record<string, number>; // output per packaging
};

export type ArchiveRow = {
  year: number;
  month: number; // 1-12
  sales?: number;
  costs?: ArchiveCosts;
  sizeQty?: Record<string, number>;
  production?: ArchiveProduction;
};

export const ymKey = (year: number, month: number) => `${year}-${String(month).padStart(2, "0")}`;

export const costTotal = (c: ArchiveCosts | undefined) =>
  c ? COST_KEYS.reduce((s, k) => s + (c[k] ?? 0), 0) : 0;
