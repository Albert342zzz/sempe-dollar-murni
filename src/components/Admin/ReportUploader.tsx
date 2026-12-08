"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FiUploadCloud, FiFile } from "react-icons/fi";
import { uploadReport, type UploadState } from "@/app/admin/reports/actions";
import { MONTH_NAMES } from "@/lib/months";
import { formatRupiah } from "@/lib/flavors";
import Spinner from "@/components/Spinner";
import Modal from "@/components/Modal";
import Select from "@/components/Select";

const now = new Date();
const YEARS = Array.from({ length: 6 }, (_, i) => now.getFullYear() - i);

export default function ReportUploader() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [year, setYear] = useState(now.getFullYear());
  const [conflict, setConflict] = useState<UploadState["conflict"] | null>(null);
  // Saved, but piutang payments were deleted: say so before leaving the page.
  const [done, setDone] = useState<{ reportId: number; dropped: number } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  function submit(mode?: "replace") {
    if (!file) return;
    setError(null);
    const formData = new FormData();
    formData.append("file", file);
    formData.append("month", String(month));
    formData.append("year", String(year));
    if (mode) formData.append("mode", mode);

    startTransition(async () => {
      const res = await uploadReport(formData);
      if (res.conflict) {
        setConflict(res.conflict);
        return;
      }
      if (!res.ok) {
        setError(res.error ?? "Gagal mengunggah.");
        return;
      }
      setConflict(null);
      if (res.droppedPayments && res.reportId) {
        setDone({ reportId: res.reportId, dropped: res.droppedPayments });
        return;
      }
      router.push(`/admin/reports/${res.reportId}`);
    });
  }

  return (
    <>
      <button
        onClick={() => {
          setDone(null);
          setOpen(true);
        }}
        className="inline-flex items-center gap-2 rounded-lg bg-terracotta px-5 py-2.5 text-sm text-white transition hover:bg-brown"
      >
        <FiUploadCloud /> Unggah Laporan
      </button>

      {open && (
        <Modal
          title="Unggah Rincian Penjualan"
          icon={<FiUploadCloud className="text-xl" />}
          onClose={() => setOpen(false)}
          dismissable={!pending}
        >
          <p className="text-sm text-ink/60">
            Pilih periode lalu unggah file Excel (.xlsx/.xls, maks 5 MB).
          </p>

          <div className="mt-4 grid grid-cols-2 gap-3">
            <div>
              <span className="mb-1 block text-xs font-medium text-ink/60">Bulan</span>
              <Select
                label="Bulan"
                value={String(month)}
                onChange={(v) => { setMonth(Number(v)); setConflict(null); }}
                disabled={pending}
                options={MONTH_NAMES.map((name, i) => ({ value: String(i + 1), label: name }))}
              />
            </div>
            <div>
              <span className="mb-1 block text-xs font-medium text-ink/60">Tahun</span>
              <Select
                label="Tahun"
                value={String(year)}
                onChange={(v) => { setYear(Number(v)); setConflict(null); }}
                disabled={pending}
                options={YEARS.map((y) => ({ value: String(y), label: String(y) }))}
              />
            </div>
          </div>

          <label
            className={`mt-3 flex cursor-pointer items-center gap-2 rounded-lg border border-brown/20 bg-cream-soft px-4 py-2.5 text-sm text-ink transition hover:bg-cream ${
              pending ? "pointer-events-none opacity-60" : ""
            }`}
          >
            <FiFile className="text-base" />
            {file ? "Ganti file" : "Pilih file Excel"}
            <input
              ref={inputRef}
              type="file"
              accept=".xlsx,.xls"
              className="hidden"
              disabled={pending}
              onChange={(e) => {
                setError(null);
                setConflict(null);
                setFile(e.target.files?.[0] ?? null);
              }}
            />
          </label>

          {file && (
            <p className="mt-2 truncate text-xs text-ink/50">
              File terpilih: <span className="text-ink/70">{file.name}</span>
            </p>
          )}
          {error && <p className="mt-3 text-sm text-terracotta">{error}</p>}

          {done ? (
            <div className="mt-4 rounded-xl border border-terracotta/30 bg-terracotta/5 p-4 text-sm text-ink">
              <p className="font-medium">Laporan tersimpan.</p>
              <p className="mt-1 text-ink/70">
                {done.dropped} pembayaran piutang ikut terhapus karena ID Nota-nya tidak ada di file ini. Catat ulang
                pembayarannya di menu Piutang kalau masih diperlukan.
              </p>
              <div className="mt-4 flex justify-end">
                <button
                  onClick={() => router.push(`/admin/reports/${done.reportId}`)}
                  className="rounded-lg bg-terracotta px-4 py-2 text-sm text-white transition hover:bg-brown"
                >
                  Lihat laporan
                </button>
              </div>
            </div>
          ) : conflict ? (
            <div className="mt-4 rounded-xl border border-gold/40 bg-gold/10 p-4 text-sm text-ink">
              <p className="font-medium">{conflict.label} sudah punya data penjualan.</p>
              <p className="mt-1 text-ink/70">
                Tersimpan {formatRupiah(conflict.totalAmount)} dari {conflict.totalQty} pcs
                (sumber: {conflict.sources.join(", ")}). Mau diganti dengan isi file ini?
              </p>
              {conflict.payments > 0 && (
                <p className={`mt-2 ${conflict.droppedPayments > 0 ? "font-medium text-terracotta" : "text-ink/70"}`}>
                  {conflict.droppedPayments > 0
                    ? `${conflict.droppedPayments} dari ${conflict.payments} pembayaran piutang di bulan ini akan ikut terhapus, karena ID Nota-nya tidak ada di file ini.`
                    : `${conflict.payments} pembayaran piutang di bulan ini tetap tersimpan, karena ID Nota-nya cocok dengan file ini.`}
                </p>
              )}
              <div className="mt-4 flex flex-wrap justify-end gap-2">
                <button
                  onClick={() => {
                    setConflict(null);
                    setOpen(false);
                  }}
                  disabled={pending}
                  className="rounded-lg border border-brown/20 px-4 py-2 text-sm text-ink/70 transition hover:bg-cream-soft disabled:opacity-50"
                >
                  Simpan yang lama
                </button>
                <button
                  onClick={() => submit("replace")}
                  disabled={pending}
                  className="inline-flex items-center gap-2 rounded-lg bg-terracotta px-4 py-2 text-sm text-white transition hover:bg-brown disabled:opacity-50"
                >
                  {pending && <Spinner className="h-4 w-4" />}
                  Ganti dengan yang baru
                </button>
              </div>
            </div>
          ) : (
          <div className="mt-6 flex justify-end gap-2">
            <button
              onClick={() => !pending && setOpen(false)}
              className="rounded-lg border border-brown/20 px-4 py-2 text-sm text-ink/70 transition hover:bg-cream-soft"
            >
              Batal
            </button>
            <button
              onClick={() => submit()}
              disabled={!file || pending}
              className="inline-flex items-center gap-2 rounded-lg bg-terracotta px-5 py-2 text-sm text-white transition hover:bg-brown disabled:cursor-not-allowed disabled:opacity-50"
            >
              {pending && <Spinner className="h-4 w-4" />}
              {pending ? "Memproses..." : "Unggah"}
            </button>
          </div>
          )}
        </Modal>
      )}
    </>
  );
}
