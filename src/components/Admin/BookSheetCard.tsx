"use client";

import { useState, useTransition } from "react";
import { FiAlertTriangle, FiCheck, FiCopy, FiExternalLink, FiUploadCloud } from "react-icons/fi";
import { SiGooglesheets } from "react-icons/si";
import { linkBookSheet, pushBookSheet, unlinkBookSheet, type BookSheetState } from "@/app/admin/sheets/actions";
import { linkSpreadsheet, pushToSheet, unlinkSpreadsheet } from "@/app/admin/sales/actions";
import type { BookKind } from "@/lib/book-sheets-sync";
import { inputClass } from "@/components/Admin/MaterialForms";
import { buttonClass } from "@/components/Button";
import Spinner from "@/components/Spinner";

type Props = {
  kind: BookKind | "PENJUALAN";
  title: string; // "Keuangan 2027"
  description: string;
  tabs: string[];
  year: number;
  serviceEmail: string | null;
  sheet: { url: string; lastPushedAt: string | null; lastPushError: string | null } | null;
  demo: boolean;
};

// The sales book is kept by the sales actions, the other two by the sheets ones.
const actionsOf = (kind: Props["kind"], year: number) =>
  kind === "PENJUALAN"
    ? {
        link: async (url: string): Promise<BookSheetState> => {
          const linked = await linkSpreadsheet(year, url);
          if (!linked.ok) return linked;
          const pushed = await pushToSheet(year); // fill it straight away
          return pushed.ok ? { ok: true, message: `${linked.message} Sudah diisi.` } : pushed;
        },
        push: (): Promise<BookSheetState> => pushToSheet(year),
        unlink: (): Promise<BookSheetState> => unlinkSpreadsheet(year),
      }
    : {
        link: (url: string) => linkBookSheet(kind, year, url),
        push: () => pushBookSheet(kind, year),
        unlink: () => unlinkBookSheet(kind, year),
      };

export default function BookSheetCard({ kind, title, description, tabs, year, serviceEmail, sheet, demo }: Props) {
  const [pending, startTransition] = useTransition();
  const actions = actionsOf(kind, year);
  const [busy, setBusy] = useState<"link" | "push" | "unlink" | null>(null);
  const [link, setLink] = useState("");
  const [result, setResult] = useState<BookSheetState | null>(null);
  const [copied, setCopied] = useState(false);

  function run(kindOfWork: "link" | "push" | "unlink", action: () => Promise<BookSheetState>) {
    setBusy(kindOfWork);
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

  function copyEmail() {
    if (!serviceEmail) return;
    navigator.clipboard?.writeText(serviceEmail).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  }

  const feedback = result && (result.error || result.message) && (
    <p className={`mt-3 text-sm ${result.ok ? "text-green-700" : "text-terracotta"}`}>{result.error ?? result.message}</p>
  );
  const tabList = (
    <p className="mt-2 flex flex-wrap gap-1.5">
      {tabs.map((t) => (
        <span key={t} className="rounded-full bg-cream-soft px-2.5 py-0.5 text-xs text-ink/70">
          {t}
        </span>
      ))}
    </p>
  );

  if (!sheet) {
    return (
      <section className="admin-card p-4 sm:p-5">
        <h2 className="flex items-center gap-2 font-semibold text-ink">
          <SiGooglesheets className="shrink-0 text-[#0f9d58]" /> {title}
          <span className="rounded-full bg-ink/5 px-2 py-0.5 text-xs font-normal text-ink/50">belum terhubung</span>
        </h2>
        <p className="mt-1 text-sm text-ink/60">{description}</p>
        {tabList}
        {demo ? (
          <p className="mt-3 text-sm text-ink/60">Menghubungkan spreadsheet dinonaktifkan di mode demo.</p>
        ) : (
          <>
            <ol className="mt-4 list-decimal space-y-1.5 pl-5 text-sm text-ink/70">
              <li>Buat satu Google Sheet kosong bernama &quot;{title}&quot; di folder Drive tahun {year}.</li>
              <li>
                Klik <b>Bagikan</b>, lalu tambahkan email ini sebagai <b>Editor</b>:
                <span className="mt-1 flex min-w-0 items-center gap-2">
                  <code className="min-w-0 truncate rounded bg-cream-soft px-2 py-1 text-xs text-ink">{serviceEmail}</code>
                  <button type="button" onClick={copyEmail} className="shrink-0 rounded-lg p-1.5 tap text-ink/60 hover:bg-cream-soft hover:text-ink" aria-label="Salin email">
                    {copied ? <FiCheck /> : <FiCopy />}
                  </button>
                </span>
              </li>
              <li>Tempel link-nya di bawah. Web langsung mengisi semua tab.</li>
            </ol>
            <form
              className="mt-3 flex flex-col gap-2 sm:flex-row"
              onSubmit={(e) => {
                e.preventDefault();
                run("link", () => actions.link(link));
              }}
            >
              <input
                className={inputClass}
                value={link}
                onChange={(e) => setLink(e.target.value)}
                placeholder="https://docs.google.com/spreadsheets/d/…"
                aria-label={`Link Google Sheets ${title}`}
                required
              />
              <button type="submit" disabled={pending} className={buttonClass({ className: "whitespace-nowrap" })}>
                {busy === "link" ? <Spinner className="h-4 w-4" /> : <SiGooglesheets />} Hubungkan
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

  return (
    <section className="admin-card p-4 sm:p-5">
      <div className="flex flex-wrap items-start gap-x-4 gap-y-3">
        <div className="min-w-0 flex-1">
          <h2 className="flex items-center gap-2 font-semibold text-ink">
            <SiGooglesheets className="shrink-0 text-[#0f9d58]" /> {title}
            <a href={sheet.url} target="_blank" rel="noopener noreferrer" className="text-ink/50 hover:text-ink" aria-label={`Buka ${title}`}>
              <FiExternalLink />
            </a>
          </h2>
          <p className="mt-0.5 text-xs text-ink/50">
            {lastPushed ? `Terakhir diperbarui ${lastPushed} WIB` : "Belum pernah diperbarui"}
            {!demo && (
              <>
                {" · "}
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => {
                    if (confirm(`Lepas Google Sheets ${title} dari web? File di Drive tidak dihapus.`)) run("unlink", () => actions.unlink());
                  }}
                  className="underline-offset-2 hover:text-ink hover:underline"
                >
                  Ganti link
                </button>
              </>
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={() => run("push", () => actions.push())}
          disabled={pending}
          className={buttonClass({ variant: "secondary" })}
        >
          {busy === "push" ? <Spinner className="h-4 w-4" /> : <FiUploadCloud />} Perbarui sekarang
        </button>
      </div>
      <p className="mt-2 text-sm text-ink/60">{description}</p>
      {tabList}
      {sheet.lastPushError && (
        <p className="mt-3 flex gap-2 rounded-lg border border-terracotta/30 bg-terracotta/5 px-3 py-2 text-sm text-terracotta">
          <FiAlertTriangle className="mt-0.5 shrink-0" />
          <span>
            Pembaruan otomatis terakhir gagal: {sheet.lastPushError} Klik <b>Perbarui sekarang</b> untuk mencoba lagi.
          </span>
        </p>
      )}
      {feedback}
    </section>
  );
}
