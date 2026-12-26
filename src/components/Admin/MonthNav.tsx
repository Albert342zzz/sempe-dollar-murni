import StepNav from "@/components/Admin/ui/StepNav";
import { monthLabel } from "@/lib/months";
import { ALLOW_FUTURE_ENTRY, isFutureMonth, shiftMonth, type YearMonth } from "@/lib/sales-month";

export const ymParam = (ym: YearMonth) => `${ym.year}-${String(ym.month).padStart(2, "0")}`;

// Previous / next month links for pages that take ?m=YYYY-MM.
export default function MonthNav({ basePath, ym, allowFuture = ALLOW_FUTURE_ENTRY }: { basePath: string; ym: YearMonth; allowFuture?: boolean }) {
  const next = shiftMonth(ym, 1);
  return (
    <StepNav
      unit="Bulan"
      label={monthLabel(ym.month, ym.year)}
      prev={`${basePath}?m=${ymParam(shiftMonth(ym, -1))}`}
      next={allowFuture || !isFutureMonth(next) ? `${basePath}?m=${ymParam(next)}` : null}
    />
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
