// Saving the same form twice must not record it twice (server only).
//
// On a bad connection the save can succeed while its answer gets lost: the
// form says "Coba lagi", and the second try would record the money again. So a
// form sends a key along (components/Admin/use-request-key.ts) that stays the
// same for every try. The key is written in the same transaction as the record,
// so either both are saved or neither is; the second try hits the primary key,
// also when both arrive at the same moment, and gets the first answer back.

import { createHash } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { isRequestKey } from "@/lib/request-key";

type Tx = Prisma.TransactionClient;
export type SavedOnce = { ok: true; id: number | null; repeated: boolean } | { ok: false; error: string };

// Throw it inside `save` to undo everything, with a message for the admin.
export class Refused extends Error {}

const CHANGED = "Isian ini sebelumnya sudah tersimpan, lalu diubah. Muat ulang halaman, cek catatannya, dan ubah di sana.";

// `action` and `content` say what is being saved: the same key with something
// else in it is refused, never quietly answered with "saved".
// `save` does all its work through `tx` and may return the new row's id.
// Without a key it is saved as usual, only without the protection.
export async function saveOnce(
  request: { key: string | undefined; action: string; content: unknown },
  save: (tx: Tx) => Promise<number | void>,
  options?: { timeout?: number },
): Promise<SavedOnce> {
  const { key, action, content } = request;
  if (key !== undefined && !isRequestKey(key)) return { ok: false, error: "Permintaan tidak valid. Muat ulang halaman." };
  const fingerprint = createHash("sha256").update(JSON.stringify([action, content])).digest("hex");
  try {
    const id = await prisma.$transaction(async (tx) => {
      // First, so a second try waits here until the first one is done.
      if (key) await tx.savedRequest.create({ data: { key, fingerprint } });
      const saved = (await save(tx)) ?? null;
      if (key && saved !== null) await tx.savedRequest.update({ where: { key }, data: { resultId: saved } });
      return saved;
    }, options);
    return { ok: true, id, repeated: false };
  } catch (e) {
    if (e instanceof Refused) return { ok: false, error: e.message };
    // This try was undone, so a key that is there comes from an earlier one.
    const earlier = key ? await prisma.savedRequest.findUnique({ where: { key } }) : null;
    if (!earlier) throw e;
    if (earlier.fingerprint !== fingerprint) return { ok: false, error: CHANGED };
    return { ok: true, id: earlier.resultId, repeated: true };
  }
}
