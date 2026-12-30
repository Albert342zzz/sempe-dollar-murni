"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@/generated/prisma/client";
import { isAdmin } from "@/lib/require-admin";
import { DEMO_LOCKED_MESSAGE, isDemoMode } from "@/lib/demo/guard";
import { readImageFile } from "@/lib/gallery-upload";

export type GalleryState = { ok: boolean; error?: string };

function revalidate() {
  revalidatePath("/admin/gallery");
  revalidatePath("/gallery");
}

// Replace an entry's image (alt text and order stay the same).
export async function replaceGalleryImage(
  formData: FormData
): Promise<GalleryState> {
  if (!(await isAdmin())) return { ok: false, error: "Tidak diizinkan." };
  if (isDemoMode()) return { ok: false, error: DEMO_LOCKED_MESSAGE };

  const id = Number(formData.get("id"));
  if (!Number.isInteger(id)) return { ok: false, error: "ID tidak valid." };

  const img = await readImageFile(formData.get("file"));
  if ("error" in img) return { ok: false, error: img.error };

  await prisma.galleryImage.update({
    where: { id },
    data: { data: img.data, mimeType: img.mimeType },
  });

  revalidate();
  return { ok: true };
}

// Update a photo's alt text (description).
export async function updateGalleryAlt(
  id: number,
  alt: string
): Promise<GalleryState> {
  if (!(await isAdmin())) return { ok: false, error: "Tidak diizinkan." };
  if (isDemoMode()) return { ok: false, error: DEMO_LOCKED_MESSAGE };
  const clean = alt.trim();
  if (!clean) return { ok: false, error: "Deskripsi tidak boleh kosong." };
  await prisma.galleryImage.update({ where: { id }, data: { alt: clean } });
  revalidate();
  return { ok: true };
}

// Delete a photo.
export async function deleteGalleryImage(id: number): Promise<GalleryState> {
  if (!(await isAdmin())) return { ok: false, error: "Tidak diizinkan." };
  if (isDemoMode()) return { ok: false, error: DEMO_LOCKED_MESSAGE };
  await prisma.galleryImage.delete({ where: { id } });
  revalidate();
  return { ok: true };
}

// Save the new order (from drag-and-drop) in a SINGLE SQL statement:
// one round-trip, atomic, and it leaves updatedAt untouched (image cache URLs stay valid).
export async function reorderGalleryImages(
  ids: number[]
): Promise<GalleryState> {
  if (!(await isAdmin())) return { ok: false, error: "Tidak diizinkan." };
  if (isDemoMode()) return { ok: false, error: DEMO_LOCKED_MESSAGE };
  const clean = ids.filter((id) => Number.isInteger(id));
  if (clean.length === 0) return { ok: true };

  const position = Prisma.join(clean.map((id, i) => Prisma.sql`WHEN ${id} THEN CAST(${i} AS DECIMAL(10, 0))`), " ");
  await prisma.$executeRaw`
    UPDATE "GalleryImage" SET "sortOrder" = CASE "id" ${position} END WHERE "id" IN (${Prisma.join(clean)})`;

  revalidate();
  return { ok: true };
}
