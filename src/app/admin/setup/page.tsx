import Link from "next/link";
import { FiCheckCircle, FiChevronRight, FiCircle } from "react-icons/fi";
import { buttonClass } from "@/components/Button";
import { todayWib } from "@/lib/materials";
import { missingRequired, setupYear } from "@/lib/book-setup";
import { loadSetupSteps } from "@/lib/book-setup-data";
import AdminPage from "@/components/Admin/ui/AdminPage";

export const dynamic = "force-dynamic";

// "Persiapan buku": one page that checks, from the data itself, everything a
// new book year needs before its first entry, with a link to where each
// piece is filled in.
export default async function SetupPage({ searchParams }: { searchParams: Promise<{ y?: string }> }) {
  const asked = Number((await searchParams).y);
  const year = Number.isInteger(asked) && asked >= 2020 && asked <= 2100 ? asked : setupYear(todayWib());
  const steps = await loadSetupSteps(year);
  const required = steps.filter((s) => !s.optional);
  const left = missingRequired(steps).length;

  return (
    <AdminPage
      className="mx-auto max-w-3xl"
      title={<>Persiapan Buku {year}</>}
      description={<span className="text-base">Isi semuanya sebelum mencatat transaksi pertama {year}. Kalau ada yang terlewat, laba Januari dan saldo kas akan salah.</span>}
      short={`Yang perlu diisi sebelum buku ${year} dimulai.`}
    >
      <p
        className={`rounded-2xl px-4 py-3 text-base font-medium ${
          left ? "bg-amber-50 text-amber-900" : "bg-olive/10 text-olive"
        }`}
      >
        {left
          ? `${required.length - left} dari ${required.length} langkah wajib selesai. ${left} lagi.`
          : `Semua langkah wajib sudah selesai. Buku ${year} siap dipakai.`}
      </p>

      <ol className="mt-5 space-y-3">
        {steps.map((s, i) => (
          <li key={s.key} className="admin-card p-4 sm:flex sm:items-center sm:gap-4">
            <div className="flex min-w-0 flex-1 gap-3">
              {s.done ? (
                <FiCheckCircle className="mt-0.5 shrink-0 text-2xl text-olive" aria-label="Selesai" />
              ) : (
                <FiCircle className="mt-0.5 shrink-0 text-2xl text-ink/30" aria-label="Belum" />
              )}
              <div className="min-w-0">
                <p className="text-lg font-semibold text-ink">
                  {i + 1}. {s.title}
                  {s.optional && <span className="ml-2 text-sm font-normal text-ink/50">(kalau ada)</span>}
                </p>
                <p className="text-base text-ink/70 [overflow-wrap:anywhere]">{s.detail}</p>
              </div>
            </div>
            <Link
              href={s.href}
              className={buttonClass({ variant: s.done ? "secondary" : "primary", className: "mt-3 shrink-0 sm:mt-0" })}
            >
              {s.done ? "Lihat" : "Isi"} <FiChevronRight />
            </Link>
          </li>
        ))}
      </ol>
    </AdminPage>
  );
}
