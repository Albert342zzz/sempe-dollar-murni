// =============================================================================
// SALES CODES (from the owner's manual Excel format)
// =============================================================================
// The owner's Excel file uses TWO code columns to identify a product:
//   • "Quantity" column → SIZE code  (e.g. DK = 350gr)
//   • "Rasa" column     → FLAVOR code (e.g. kj = keju)
// One product = flavor + size, e.g. kj + DK = "Keju 350gr".
//
// A row is counted as a BUSINESS sale only if its size code is recognised
// (exists in SIZE_CODES). Uncoded personal/daily rows are discarded.
// =============================================================================

export type CodeDef = { code: string; label: string };

// SIZE codes (from "Quantity" column). Labels match the system's size list.
export const SIZE_CODES: CodeDef[] = [
  { code: "TK", label: "150gr" },
  { code: "KP", label: "230gr" },
  { code: "TB", label: "250gr" },
  { code: "DK", label: "350gr" },
  { code: "1/2", label: "500gr" },
  { code: "DS", label: "700gr" },
  { code: "Dus", label: "3kg (karton)" },
  { code: "Kaleng", label: "3kg (kaleng)" },
  // Extra packagings sold but not (yet) in the public catalog.
  { code: "plastik dof 230", label: "230gr plastik dof" },
  { code: "FBM", label: "FBM" },
];

// FLAVOR codes (from "Rasa" column).
export const FLAVOR_CODES: CodeDef[] = [
  { code: "w", label: "Wijen" },
  { code: "p", label: "Pisang" },
  { code: "b", label: "Brownies" },
  { code: "c", label: "Cokelat" },
  { code: "cap", label: "Cappuccino" },
  { code: "kj", label: "Keju" },
  { code: "coco", label: "Cocopandan" },
  { code: "d", label: "Durian" },
  { code: "k", label: "Kopi" },
  { code: "m", label: "Mocha" },
];

function normalize(raw: unknown): string {
  return String(raw ?? "").trim().toUpperCase();
}

// Accept the code ("kj", "DK") or the full label ("Keju", "350gr").
// Codes win if a label ever collides with another entry's code.
function byCodeOrLabel(defs: CodeDef[]): Map<string, CodeDef> {
  const map = new Map(defs.map((c) => [normalize(c.label), c]));
  for (const c of defs) map.set(normalize(c.code), c);
  return map;
}

const sizeByCode = byCodeOrLabel(SIZE_CODES);
const flavorByCode = byCodeOrLabel(FLAVOR_CODES);

export function sizeCodeOf(label: string): string {
  return SIZE_CODES.find((c) => c.label === label)?.code ?? label;
}

export function flavorCodeOf(label: string): string {
  return FLAVOR_CODES.find((c) => c.label === label)?.code ?? label;
}

export function lookupSize(raw: unknown): CodeDef | undefined {
  const key = normalize(raw);
  return key ? sizeByCode.get(key) : undefined;
}

export function lookupFlavor(raw: unknown): CodeDef | undefined {
  const key = normalize(raw);
  return key ? flavorByCode.get(key) : undefined;
}
