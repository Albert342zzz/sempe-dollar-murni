// In the browser: shrink the photo, send it, get back what was read.

import type { NotaReading } from "@/lib/nota-photo/reading";

const LONG_SIDE = 1568;

// Phone photos are 3 to 12 MB; the text stays readable at a tenth of that, and
// it uploads in a second on a slow connection.
async function shrink(file: File): Promise<Blob> {
  try {
    const image = await createImageBitmap(file, { imageOrientation: "from-image" });
    const k = Math.min(1, LONG_SIDE / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(image.width * k);
    canvas.height = Math.round(image.height * k);
    canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
    image.close();
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.85));
    return blob ?? file;
  } catch {
    return file; // a format this browser can't draw: the server tries
  }
}

export async function sendNotaPhoto(file: File): Promise<{ callId: string; reading: NotaReading } | { error: string }> {
  try {
    const form = new FormData();
    form.set("photo", new File([await shrink(file)], "nota.jpg", { type: "image/jpeg" }));
    const res = await fetch("/api/admin/nota-photo", { method: "POST", body: form });
    const data = await res.json().catch(() => null);
    if (res.ok && data?.reading) return data;
    return { error: data?.error ?? "Foto belum bisa dibaca. Coba lagi." };
  } catch {
    return { error: "Koneksi bermasalah. Coba lagi, atau isi nota seperti biasa." };
  }
}
