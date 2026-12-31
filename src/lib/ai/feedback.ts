// What people say or do after an AI answer, added to its row in the AI log.
// Callers check that it is an admin. Never throws: feedback is a bonus, the
// answer or the nota it is about must not fail because of it.

import { prisma } from "@/lib/prisma";
import type { PhotoOutcome } from "@/lib/nota-photo/outcome";

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

async function update(id: string, feature: string, data: { rating: number | null } | { outcome: PhotoOutcome }): Promise<boolean> {
  if (!UUID.test(id)) return false;
  try {
    return (await prisma.aiCall.updateMany({ where: { id, feature }, data })).count === 1;
  } catch (err) {
    console.error("[ai-log] feedback not saved", err);
    return false;
  }
}

export const saveRating = (id: string, rating: 1 | -1 | null) => update(id, "assistant", { rating });
export const savePhotoOutcome = (id: string, outcome: PhotoOutcome) => update(id, "nota-photo", { outcome });
