"use client";

// "Invoice" button for one receipt: opens a preview of the invoice (A4) with
// two big actions, "Kirim ke WhatsApp" and "Simpan ke HP".
//
// The invoice is one PNG per A4 page (usually one). All pages are fetched as
// soon as the preview opens, so tapping "Kirim" can open the phone's share
// menu at once (some phones refuse to open it when the tap has to wait for a
// download first). The share menu sends the pictures themselves to WhatsApp;
// a wa.me link can only carry text.

import { useEffect, useRef, useState } from "react";
import { FaWhatsapp } from "react-icons/fa";
import { FiDownload, FiFileText, FiRefreshCw } from "react-icons/fi";
import Button, { type ButtonSize } from "@/components/Button";
import Modal from "@/components/Modal";
import Spinner from "@/components/Spinner";

type Loaded = { files: File[]; urls: string[] };

function fileNameOf(res: Response, page: number): string {
  const m = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") ?? "");
  return m?.[1] ?? `Invoice-${page}.png`;
}

async function fetchPage(receiptId: number, page: number): Promise<{ file: File; count: number }> {
  const res = await fetch(`/api/admin/sales/invoice/${receiptId}?page=${page}`, { cache: "no-store" });
  if (!res.ok) throw new Error(await res.text());
  const file = new File([await res.blob()], fileNameOf(res, page), { type: "image/png" });
  return { file, count: Number(res.headers.get("X-Invoice-Pages")) || 1 };
}

// Browsers may block many downloads fired at the same moment; space them out.
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

export default function InvoiceButton({
  receiptId,
  phone,
  size = "lg",
  label = "Invoice (gambar)",
}: {
  receiptId: number;
  // The shop's WhatsApp number (62…), used when the phone can't share files.
  phone: string | null;
  size?: ButtonSize;
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const urlsRef = useRef<string[]>([]);

  const freeUrls = () => {
    urlsRef.current.forEach((u) => URL.revokeObjectURL(u));
    urlsRef.current = [];
  };

  // Free the pictures' memory when the component goes away.
  useEffect(() => freeUrls, []);

  async function load() {
    setError(null);
    setLoaded(null);
    try {
      const first = await fetchPage(receiptId, 1);
      const rest = await Promise.all(
        Array.from({ length: first.count - 1 }, (_, i) => fetchPage(receiptId, i + 2)),
      );
      const files = [first, ...rest].map((p) => p.file);
      freeUrls();
      urlsRef.current = files.map((f) => URL.createObjectURL(f));
      setLoaded({ files, urls: urlsRef.current });
    } catch {
      setError("Invoice gagal dibuat. Periksa internet, lalu coba lagi.");
    }
  }

  function show() {
    setOpen(true);
    setNotice(null);
    void load();
  }

  async function save() {
    if (!loaded) return;
    for (const [i, file] of loaded.files.entries()) {
      if (i) await pause(400);
      const a = document.createElement("a");
      a.href = loaded.urls[i];
      a.download = file.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
    }
  }

  async function share() {
    if (!loaded) return;
    setNotice(null);
    const { files } = loaded;
    if (typeof navigator.canShare === "function" && navigator.canShare({ files })) {
      try {
        await navigator.share({ files, title: "Invoice" });
      } catch (err) {
        // Closing the share menu is not an error.
        if ((err as DOMException)?.name !== "AbortError") {
          setNotice("Menu bagikan tidak bisa dibuka. Pakai \"Simpan ke HP\", lalu kirim gambarnya dari WhatsApp.");
        }
      }
      return;
    }
    // Computers (and old phones) can't hand a file to WhatsApp: save it, then
    // open the shop's chat so the picture can be attached there.
    // Open the chat first: a window opened after the downloads' pauses would
    // no longer count as a tap and could be blocked.
    window.open(phone ? `https://wa.me/${phone}` : "https://web.whatsapp.com/", "_blank", "noopener,noreferrer");
    setNotice(
      files.length > 1
        ? `${files.length} halaman invoice diunduh. Lampirkan gambarnya di chat WhatsApp yang terbuka.`
        : "Gambar invoice sudah diunduh. Lampirkan gambarnya di chat WhatsApp yang terbuka.",
    );
    await save();
  }

  return (
    <>
      <Button variant="secondary" size={size} onClick={show}>
        <FiFileText className={size === "sm" ? "" : "text-xl"} /> {label}
      </Button>

      {open && (
        <Modal title="Invoice" icon={<FiFileText />} onClose={() => setOpen(false)}>
          <div className="space-y-4">
            <div className="flex max-h-[55dvh] min-h-48 flex-col items-stretch justify-start gap-3 overflow-y-auto rounded-xl border border-brown/15 bg-brown/5 p-2">
              {loaded ? (
                loaded.urls.map((url, i) => (
                  <figure key={url} className="m-0">
                    {/* A blob: URL of the generated PNG, so next/image doesn't apply. */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={url}
                      alt={loaded.urls.length > 1 ? `Pratinjau invoice halaman ${i + 1}` : "Pratinjau invoice"}
                      className="block h-auto w-full rounded-md bg-white shadow-sm"
                    />
                    {loaded.urls.length > 1 && (
                      <figcaption className="mt-1 text-center text-sm text-ink/60">
                        Halaman {i + 1} dari {loaded.urls.length}
                      </figcaption>
                    )}
                  </figure>
                ))
              ) : error ? (
                <div className="flex flex-col items-center gap-3 p-6 text-center">
                  <p className="text-base text-rose-800">{error}</p>
                  <Button size="sm" variant="secondary" onClick={() => void load()}>
                    <FiRefreshCw /> Coba lagi
                  </Button>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-3 p-10 text-ink/60">
                  <Spinner className="h-8 w-8" />
                  <p>Membuat invoice…</p>
                </div>
              )}
            </div>

            <Button
              size="lg"
              disabled={!loaded}
              onClick={() => void share()}
              className="bg-[#128C7E] hover:bg-[#0f7a6e]"
            >
              <FaWhatsapp className="text-2xl" /> Kirim ke WhatsApp
            </Button>
            <Button size="lg" variant="secondary" disabled={!loaded} onClick={() => void save()}>
              <FiDownload className="text-xl" />
              <span className="sm:hidden">Simpan ke HP</span>
              <span className="hidden sm:inline">Simpan gambar</span>
            </Button>
            {notice && <p className="rounded-xl bg-cream-soft p-3 text-base text-ink/80">{notice}</p>}
          </div>
        </Modal>
      )}
    </>
  );
}
