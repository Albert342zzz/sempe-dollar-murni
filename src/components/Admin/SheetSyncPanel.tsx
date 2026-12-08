"use client";

import { useState, useTransition, type ReactNode } from "react";
import { FiCheck, FiCopy, FiDownloadCloud, FiExternalLink, FiUploadCloud } from "react-icons/fi";
import { SiGooglesheets } from "react-icons/si";
import { formatRupiah } from "@/lib/flavors";
import { MONTH_NAMES } from "@/lib/months";
import {
  linkSpreadsheet,
  pullFromSheet,
  pushToSheet,
  unlinkSpreadsheet,
  type SheetState,
} from "@/app/admin/sales/actions";
import { inputClass, primaryButton, secondaryButton } from "@/components/Admin/MaterialForms";
import Spinner from "@/components/Spinner";

type Props = {
  year: number;
  month: number;
  configured: boolean; // service account env vars are set
  serviceEmail: string | null;
  sheet: { url: string; lastPushedAt: string | null; lastPushError: string | null } | null;
  demo: boolean;
};

type Busy = "link" | "push" | "pull" | "unlink" | null;

const smallButton = secondaryButton.replace("px-4 py-2.5", "px-3 py-2");

export default function SheetSyncPanel({ year, month, configured, serviceEmail, sheet, demo }: Props) {
  const [pending, startTransition] = useTransition();
  const [busy, setBusy] = useState<Busy>(null);
  const [link, setLink] = useState("");
  const [result, setResult] = useState<SheetState | null>(null);
  const [copied, setCopied] = useState(false);
  const monthName = MONTH_NAMES[month - 1];

  function run(kind: Busy, action: () => Promise<SheetState>) {
    setBusy(kind);
    setResult(null);
    startTransition(async () => {
      try {
        setResult(await action());
      } catch {
        setResult({ ok: false, error: "Terjadi kesalahan. Coba lagi." });
      } finally {
        setBusy(null);
      }
    });
  }

  function push() {
    if (!confirm(`Semua tab Google Sheets ${year} akan ditulis ulang dari data di web. Lanjutkan?`)) return;
    run("push", () => pushToSheet(year));
  }

  function copyEmail() {
    if (!serviceEmail) return;
    navigator.clipboard?.writeText(serviceEmail).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  }

  const icon = (kind: Busy, fallback: ReactNode) => (busy === kind ? <Spinner className="h-4 w-4" /> : fallback);

  const feedback = result && !result.conflict && (result.error || result.message) && (
    <p className={`mt-3 text-sm ${result.ok ? "text-green-700" : "text-terracotta"}`}>{result.error ?? result.message}</p>
  );

  if (!configured) {
    return (
      <section className="flex items-start gap-3 rounded-2xl border border-brown/15 bg-cream p-4 text-sm text-ink/60">
        <SiGooglesheets className="mt-0.5 shrink-0 text-lg text-ink/40" />
        <p>
          Sinkron Google Sheets belum aktif. Isi <code>GOOGLE_SERVICE_ACCOUNT_EMAIL</code> dan{" "}
          <code>GOOGLE_PRIVATE_KEY</code> di pengaturan server untuk menyalakannya.
        </p>
      </section>
    );
  }

  if (!sheet) {
    return (
      <section className="rounded-2xl border border-brown/15 bg-cream p-4 sm:p-5">
        <h2 className="flex items-center gap-2 font-semibold text-ink">
          <SiGooglesheets className="text-[#0f9d58]" /> Hubungkan Google Sheets {year}
        </h2>
        {demo ? (
          <p className="mt-2 text-sm text-ink/60">Menghubungkan spreadsheet dinonaktifkan di mode demo.</p>
        ) : (
          <>
            <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-sm text-ink/70">
              <li>Buat satu Google Sheet kosong untuk tahun {year} di folder Drive kamu.</li>
              <li>
                Klik <b>Bagikan</b>, lalu tambahkan email ini sebagai <b>Editor</b>:
                <span className="mt-1 flex min-w-0 items-center gap-2">
                  <code className="min-w-0 truncate rounded bg-cream-soft px-2 py-1 text-xs text-ink">{serviceEmail}</code>
                  <button type="button" onClick={copyEmail} className="shrink-0 rounded-lg p-1.5 text-ink/60 hover:bg-cream-soft hover:text-ink" aria-label="Salin email">
                    {copied ? <FiCheck /> : <FiCopy />}
                  </button>
                </span>
              </li>
              <li>Tempel link spreadsheet-nya di bawah. Web akan mengisi tab Ringkasan, Nota, Rincian, Pembayaran, Piutang dan Toko.</li>
            </ol>
            <form
              className="mt-4 flex flex-col gap-2 sm:flex-row"
              onSubmit={(e) => {
                e.preventDefault();
                run("link", () => linkSpreadsheet(year, link));
              }}
            >
              <input
                className={inputClass}
                value={link}
                onChange={(e) => setLink(e.target.value)}
                placeholder="https://docs.google.com/spreadsheets/d/…"
                required
              />
              <button type="submit" disabled={pending} className={`${primaryButton} justify-center whitespace-nowrap`}>
                {icon("link", <SiGooglesheets />)} Hubungkan
              </button>
            </form>
          </>
        )}
        {feedback}
      </section>
    );
  }

  const lastPushed = sheet.lastPushedAt
    ? new Date(sheet.lastPushedAt).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" })
    : null;
  const conflict = result?.conflict;

  return (
    <section className="rounded-2xl border border-brown/15 bg-cream p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="min-w-0 flex-1">
          <h2 className="flex items-center gap-2 font-semibold text-ink">
            <SiGooglesheets className="shrink-0 text-[#0f9d58]" /> Google Sheets {year}
            <a href={sheet.url} target="_blank" rel="noopener noreferrer" className="text-ink/50 hover:text-ink" aria-label="Buka Google Sheets">
              <FiExternalLink />
            </a>
          </h2>
          <p className="mt-0.5 text-xs text-ink/50">
            {lastPushed ? `Terakhir dikirim ${lastPushed} WIB` : "Belum pernah dikirim"}
            {!demo && (
              <>
                {" · "}
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => {
                    if (confirm(`Lepas Google Sheets ${year} dari web? File di Drive tidak dihapus.`)) run("unlink", () => unlinkSpreadsheet(year));
                  }}
                  className="underline-offset-2 hover:text-ink hover:underline"
                >
                  Ganti link
                </button>
              </>
            )}
          </p>
        </div>
        <div className="flex w-full gap-2 sm:w-auto">
          <button type="button" onClick={push} disabled={pending} className={`${smallButton} flex-1 justify-center sm:flex-none`}>
            {icon("push", <FiUploadCloud />)} Kirim ulang
          </button>
          <button
            type="button"
            onClick={() => run("pull", () => pullFromSheet(year, month, false))}
            disabled={pending}
            className={`${smallButton} flex-1 justify-center sm:flex-none`}
          >
            {icon("pull", <FiDownloadCloud />)} Impor<span className="hidden sm:inline">{monthName}</span>
          </button>
        </div>
      </div>

      <p className="mt-3 text-xs text-ink/50">
        Web adalah buku induknya: setiap nota, pembayaran, atau saldo awal berubah, seluruh file otomatis diperbarui.
        Tab di Google Sheets hanya salinan dan akan menampilkan peringatan kalau diedit. <b>Impor</b> hanya untuk
        memasukkan penjualan yang terlanjur dicatat langsung di Sheets.
      </p>

      {sheet.lastPushError && (
        <p className="mt-3 rounded-lg border border-terracotta/30 bg-terracotta/5 px-3 py-2 text-sm text-terracotta">
          Pengiriman otomatis terakhir gagal: {sheet.lastPushError} Klik <b>Kirim ulang</b> untuk mencoba lagi.
        </p>
      )}

      {conflict && (
        <div className="mt-4 rounded-xl border border-gold/40 bg-gold/10 p-3 text-sm text-brown">
          <p>
            {monthName} {year} sudah punya data di web. Ganti dengan penjualan {monthName} dari Google Sheets?
            {!!conflict.web.payments && (
              <>
                {" "}
                {conflict.web.droppedPayments ? (
                  <b className="text-terracotta">
                    {conflict.web.droppedPayments} dari {conflict.web.payments} pembayaran piutang akan ikut terhapus, karena
                    ID Nota-nya tidak ada di tab ini.
                  </b>
                ) : (
                  <>{conflict.web.payments} pembayaran piutang tetap tersimpan, karena ID Nota-nya cocok.</>
                )}
              </>
            )}
          </p>
          <dl className="mt-2 grid grid-cols-2 gap-2 text-xs">
            {[
              { label: "Di web sekarang", t: conflict.web },
              { label: "Di Google Sheets", t: conflict.sheet },
            ].map(({ label, t }) => (
              <div key={label} className="rounded-lg bg-cream/70 p-2">
                <dt className="text-ink/60">{label}</dt>
                <dd className="font-semibold text-ink">{formatRupiah(t.amount)}</dd>
                <dd className="text-ink/60">
                  {t.receipts} nota · {t.qty} pcs
                </dd>
              </div>
            ))}
          </dl>
          <div className="mt-3 flex flex-wrap justify-end gap-2">
            <button type="button" onClick={() => setResult(null)} disabled={pending} className={smallButton}>
              Simpan yang di web
            </button>
            <button
              type="button"
              onClick={() => run("pull", () => pullFromSheet(year, month, true))}
              disabled={pending}
              className={primaryButton.replace("px-4 py-2.5", "px-3 py-2")}
            >
              {icon("pull", <FiDownloadCloud />)} Ganti dengan Sheets
            </button>
          </div>
        </div>
      )}
      {feedback}
    </section>
  );
}
