// "< Desember 2026 >": previous / next month, year or day, as links. On phones
// it is a light card on the brown band of AdminPage, with big arrows; the arrow turns into
// a spinner while the other month is loading.

import Link from "next/link";
import { FiChevronLeft, FiChevronRight } from "react-icons/fi";
import LinkSpinner from "@/components/LinkSpinner";

const ARROW =
  "flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-2xl text-terracotta transition active:bg-brown/10 md:h-auto md:w-auto md:rounded-lg md:p-2 md:text-base md:text-ink/60 md:hover:bg-cream md:hover:text-ink";

export default function StepNav({
  label,
  prev,
  next,
  unit,
}: {
  label: string;
  prev: string | null; // null: no further
  next: string | null;
  unit: "Bulan" | "Tahun" | "Hari";
}) {
  return (
    <nav
      aria-label={`Pilih ${unit.toLowerCase()}`}
      className="flex items-center justify-between gap-1 rounded-2xl bg-cream-soft shadow-lg shadow-ink/20 md:justify-start md:rounded-none md:bg-transparent md:shadow-none"
    >
      {prev ? (
        <Link href={prev} aria-label={`${unit} sebelumnya`} className={ARROW}>
          <LinkSpinner>
            <FiChevronLeft />
          </LinkSpinner>
        </Link>
      ) : (
        <span className={`${ARROW} opacity-30`} aria-hidden>
          <FiChevronLeft />
        </span>
      )}
      <span className="min-w-20 text-center text-lg font-semibold text-ink md:text-base md:font-medium">{label}</span>
      {next ? (
        <Link href={next} aria-label={`${unit} berikutnya`} className={ARROW}>
          <LinkSpinner>
            <FiChevronRight />
          </LinkSpinner>
        </Link>
      ) : (
        <span className={`${ARROW} opacity-30`} aria-hidden>
          <FiChevronRight />
        </span>
      )}
    </nav>
  );
}
