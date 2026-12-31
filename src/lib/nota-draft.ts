// A new nota that isn't saved yet, kept on this phone, so a call, a closed
// browser or a lost connection doesn't cost the typing. Client-safe.

import type { DraftItems, PayMode } from "@/lib/nota";
import type { PhotoNotes, PhotoWarning } from "@/lib/nota-photo/check";
import { isRequestKey } from "@/lib/request-key";

export type NotaDraft = { savedAt: number; date: string; customer: string; items: DraftItems; payMode: PayMode; paidText: string; note: string; requestKey?: string; photo?: PhotoNotes };

export const DRAFT_KEY = "sdm_nota_draft";
const MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000; // older than this it is forgotten, not unfinished
const PAY_MODES: PayMode[] = ["LUNAS", "SEBAGIAN", "BELUM"];

const text = (v: unknown) => (typeof v === "string" ? v : "");

// The "check this" notes of a nota that was filled in from a photo: kept with
// the draft, or a reload would turn a doubtful nota into a normal looking one.
function photoNotes(v: unknown): PhotoNotes | undefined {
  const p = v as Partial<PhotoNotes> | undefined;
  if (!p || !Array.isArray(p.warnings) || typeof p.rowWarnings !== "object" || p.rowWarnings === null) return undefined;
  return {
    paperTotal: typeof p.paperTotal === "number" ? p.paperTotal : null,
    warnings: p.warnings.filter((w): w is PhotoWarning => typeof w?.text === "string" && ["items", "date", "shop", "payment"].includes(w.about)),
    rowWarnings: Object.fromEntries(Object.entries(p.rowWarnings).filter(([, t]) => typeof t === "string")),
    ...(typeof p.call?.id === "string" && p.call.draft && Array.isArray(p.call.draft.marked) && p.call.draft.items ? { call: p.call } : {}),
  };
}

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
    const photo = photoNotes(d.photo);
    return {
      savedAt: d.savedAt,
      date: text(d.date),
      customer: text(d.customer),
      items,
      payMode: PAY_MODES.includes(d.payMode as PayMode) ? (d.payMode as PayMode) : "LUNAS",
      paidText: text(d.paidText),
      note: text(d.note),
      ...(isRequestKey(d.requestKey) ? { requestKey: d.requestKey } : {}),
      ...(photo ? { photo } : {}),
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
