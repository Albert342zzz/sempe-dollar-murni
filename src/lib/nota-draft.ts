// A new nota that isn't saved yet, kept on this phone, so a call, a closed
// browser or a lost connection doesn't cost the typing. Client-safe.

import type { DraftItems, PayMode } from "@/lib/nota";

export type NotaDraft = { savedAt: number; date: string; customer: string; items: DraftItems; payMode: PayMode; paidText: string; note: string };

export const DRAFT_KEY = "sdm_nota_draft";
const MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000; // older than this it is forgotten, not unfinished
const PAY_MODES: PayMode[] = ["LUNAS", "SEBAGIAN", "BELUM"];

const text = (v: unknown) => (typeof v === "string" ? v : "");

// The stored text as a draft; null when there is none worth continuing.
// Products that no longer exist are left out.
export function parseDraft(stored: string | null, now: number, flavorIds: string[], sizes: string[]): NotaDraft | null {
  if (!stored) return null;
  try {
    const d = JSON.parse(stored) as Partial<NotaDraft>;
    if (typeof d.savedAt !== "number" || now - d.savedAt > MAX_AGE_MS || !/^\d{4}-\d{2}-\d{2}$/.test(text(d.date))) return null;
    const items: DraftItems = {};
    for (const [key, item] of Object.entries(d.items ?? {})) {
      const [flavorId, size] = key.split("|");
      if (flavorIds.includes(flavorId) && sizes.includes(size) && Number(item?.qty) > 0) {
        items[key] = { qty: text(item.qty), price: text(item.price), touched: item.touched === true };
      }
    }
    if (!Object.keys(items).length) return null;
    return {
      savedAt: d.savedAt,
      date: text(d.date),
      customer: text(d.customer),
      items,
      payMode: PAY_MODES.includes(d.payMode as PayMode) ? (d.payMode as PayMode) : "LUNAS",
      paidText: text(d.paidText),
      note: text(d.note),
    };
  } catch {
    return null;
  }
}

export const openDraft = (stored: string | null, flavorIds: string[], sizes: string[]) => parseDraft(stored, Date.now(), flavorIds, sizes);

const listeners = new Set<() => void>();

// Storage can be full or switched off; the nota itself must keep working.
export function storeDraft(draft: NotaDraft | null) {
  try {
    if (draft) localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    else localStorage.removeItem(DRAFT_KEY);
  } catch {}
  listeners.forEach((l) => l());
}

export function subscribeDraft(onChange: () => void) {
  listeners.add(onChange);
  window.addEventListener("storage", onChange); // another tab
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onChange);
  };
}
export function storedDraft(): string | null {
  try {
    return localStorage.getItem(DRAFT_KEY);
  } catch {
    return null;
  }
}
