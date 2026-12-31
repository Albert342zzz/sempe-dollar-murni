"use client";

// "Cadangan data": saves every record of the web as one file. Putting a file
// back is done by scripts/restore-backup.mts, on purpose not by a button.

import { useState } from "react";
import { FiCheckCircle, FiDownload } from "react-icons/fi";
import Button from "@/components/Button";
import Spinner from "@/components/Spinner";

export default function BackupCard({ demo }: { demo: boolean }) {
  const [state, setState] = useState<"idle" | "busy" | "done" | "failed">("idle");

  async function download() {
    setState("busy");
    try {
      const res = await fetch("/api/admin/backup", { cache: "no-store" });
      if (!res.ok) throw new Error(String(res.status));
      const name = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") ?? "")?.[1] ?? "cadangan-sempe.jsonl.gz";
      const url = URL.createObjectURL(await res.blob()); // rejects when the download is cut off
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      setState("done");
    } catch {
      setState("failed");
    }
  }

  return (
    <section className="admin-card p-4 sm:p-5">
      <h2 className="text-lg font-semibold text-ink md:text-base">Cadangan data</h2>
      <p className="mt-1 text-base text-ink/70 md:text-sm">
        Simpan semua catatan web dalam satu file. Lakukan sebulan sekali, lalu taruh filenya di Google Drive pribadi. Jangan dibagikan: isinya data usaha.
      </p>
      {demo ? (
        <p className="mt-3 text-base text-ink/60 md:text-sm">Dinonaktifkan di mode demo.</p>
      ) : (
        <Button variant="secondary" size="lg" className="mt-3 w-full md:w-auto" onClick={download} disabled={state === "busy"}>
          {state === "busy" ? <Spinner className="h-5 w-5" /> : <FiDownload />} {state === "busy" ? "Menyiapkan file…" : "Unduh cadangan"}
        </Button>
      )}
      <p role="status" className="empty:hidden mt-3 text-base md:text-sm">
        {state === "done" && (
          <span className="flex items-center gap-2 text-olive">
            <FiCheckCircle className="shrink-0" /> Cadangan sudah diunduh.
          </span>
        )}
        {state === "failed" && <span className="text-terracotta">Cadangan gagal dibuat. Periksa internet, lalu coba lagi.</span>}
      </p>
    </section>
  );
}
