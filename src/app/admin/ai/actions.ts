"use server";

import { isAdmin } from "@/lib/require-admin";
import { saveRating } from "@/lib/ai/feedback";

// 👍 / 👎 on an answer of the admin assistant; null takes it back.
export async function rateAnswer(callId: string, rating: 1 | -1 | null): Promise<{ ok: boolean }> {
  if (!(await isAdmin())) return { ok: false };
  if (rating !== 1 && rating !== -1 && rating !== null) return { ok: false };
  return { ok: await saveRating(String(callId), rating) };
}
