import Link from "next/link";
import { FiChevronLeft, FiChevronRight } from "react-icons/fi";
import { monthLabel } from "@/lib/months";
import { ALLOW_FUTURE_ENTRY, isFutureMonth, shiftMonth, type YearMonth } from "@/lib/sales-month";

export const ymParam = (ym: YearMonth) => `${ym.year}-${String(ym.month).padStart(2, "0")}`;

// Previous / next month links for pages that take ?m=YYYY-MM.
export default function MonthNav({ basePath, ym, allowFuture = ALLOW_FUTURE_ENTRY }: { basePath: string; ym: YearMonth; allowFuture?: boolean }) {
  const prev = shiftMonth(ym, -1);
  const next = shiftMonth(ym, 1);
  const link = "rounded-lg p-2 text-ink/60 transition hover:bg-cream hover:text-ink";
  return (
    <div className="flex items-center gap-1">
      <Link href={`${basePath}?m=${ymParam(prev)}`} aria-label="Bulan sebelumnya" className={link}>
        <FiChevronLeft />
      </Link>
      <span className="min-w-36 text-center font-medium text-ink">{monthLabel(ym.month, ym.year)}</span>
      {allowFuture || !isFutureMonth(next) ? (
        <Link href={`${basePath}?m=${ymParam(next)}`} aria-label="Bulan berikutnya" className={link}>
          <FiChevronRight />
        </Link>
      ) : (
        <span className="p-2 text-ink/20" aria-hidden>
          <FiChevronRight />
        </span>
      )}
    </div>
  );
}

// Reads ?m=YYYY-MM, falling back to the current month (and never a future one
// unless future entry is allowed).
export function parseMonthParam(m: string | undefined, currentYm: YearMonth, allowFuture = ALLOW_FUTURE_ENTRY): YearMonth {
  const asked = /^(\d{4})-(\d{2})$/.exec(m ?? "");
  const year = asked ? +asked[1] : 0;
  const month = asked ? +asked[2] : 0;
  if (!asked || year < 2000 || year > 2100 || month < 1 || month > 12) return currentYm;
  const ym = { year, month };
  return !allowFuture && isFutureMonth(ym) ? currentYm : ym;
}
