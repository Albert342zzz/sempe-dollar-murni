// What the AI returns for a photo of a paper nota: only what is written there.
// Checking, matching and deciding happen in check.ts. Client-safe.

export type ReadLine = {
  written: string; // the line as written, to show when it can't be matched
  flavor: string | null;
  size: string | null;
  qty: number | null;
  unitPrice: number | null;
  amount: number | null;
};

export type NotaReading = {
  isNota: boolean;
  day: number | null;
  month: number | null;
  year: number | null;
  shop: string | null;
  lines: ReadLine[];
  total: number | null;
  payment: "LUNAS" | "BELUM" | "SEBAGIAN" | null;
  paid: number | null;
};
