// What the admin changed between the draft the AI made from a photo and the
// nota that was saved. Every save is a small test with a known answer, on real
// handwriting. Pure and client-safe; tested in outcome.test.ts.
//
// Only counts and field names are kept: no shop, product or amount.

import { customerKey } from "@/lib/customer-key";
import type { DraftItems, PayMode } from "@/lib/nota";
import type { PhotoNotes } from "@/lib/nota-photo/check";

const FIELDS = ["date", "shop", "items", "payment"] as const;
type Field = (typeof FIELDS)[number];

// The draft as the AI left it, and which parts had a "check this" note.
export type PhotoDraftCopy = {
  date: string;
  customer: string;
  items: Record<string, { qty: string; price: string }>;
  payMode: PayMode;
  paidText: string;
  marked: string[]; // fields, and the keys of marked rows
};

export type PhotoOutcome = {
  lines: number; // products in the draft or the saved nota
  linesKept: number; // of which saved as the AI read them
  changed: Field[];
  unmarked: Field[]; // changed, although nothing asked to check it
};

// From the browser or the database: only the expected fields, or null.
export function parseOutcome(v: unknown): PhotoOutcome | null {
  const o = v as Partial<Record<keyof PhotoOutcome, unknown>> | null | undefined;
  const count = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 0 && (n as number) <= 200;
  if (!o || !count(o.lines) || !count(o.linesKept) || o.linesKept > o.lines) return null;
  if (!Array.isArray(o.changed) || !Array.isArray(o.unmarked)) return null;
  const { changed, unmarked } = o as { changed: unknown[]; unmarked: unknown[] };
  return { lines: o.lines, linesKept: o.linesKept, changed: FIELDS.filter((f) => changed.includes(f)), unmarked: FIELDS.filter((f) => unmarked.includes(f)) };
}

type Values = { date: string; customer: string; items: DraftItems; payMode: PayMode; paidText: string };

export function copyDraft(d: Values & PhotoNotes): PhotoDraftCopy {
  return {
    date: d.date,
    customer: d.customer,
    items: Object.fromEntries(Object.entries(d.items).map(([k, i]) => [k, { qty: i.qty, price: i.price }])),
    payMode: d.payMode,
    paidText: d.paidText,
    marked: [...new Set([...d.warnings.map((w) => w.about), ...Object.keys(d.rowWarnings)])],
  };
}

export function photoOutcome(read: PhotoDraftCopy, saved: Values): PhotoOutcome {
  const marked = new Set(read.marked);
  const used = (items: Record<string, { qty: string }>) => Object.keys(items).filter((k) => Number(items[k].qty) > 0);
  const keys = [...new Set([...Object.keys(read.items), ...used(saved.items)])];
  const kept = (k: string) => {
    const [a, b] = [read.items[k], saved.items[k]];
    return !!a && !!b && Number(a.qty) === Number(b.qty) && Number(a.price) === Number(b.price);
  };
  const wrongLines = keys.filter((k) => !kept(k));

  const changed: Field[] = [];
  if (read.date !== saved.date) changed.push("date");
  if (customerKey(read.customer) !== customerKey(saved.customer)) changed.push("shop");
  if (wrongLines.length) changed.push("items");
  if (read.payMode !== saved.payMode || (saved.payMode === "SEBAGIAN" && Number(read.paidText) !== Number(saved.paidText))) changed.push("payment");

  // A note about the products in general covers every line.
  const unmarked = changed.filter((f) => !marked.has(f) && (f !== "items" || wrongLines.some((k) => !marked.has(k))));
  return { lines: keys.length, linesKept: keys.length - wrongLines.length, changed, unmarked };
}
