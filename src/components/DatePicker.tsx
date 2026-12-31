"use client";

// Date field with a "slot machine" picker: day, month and year wheels that
// snap into place when scrolled (touch, mouse wheel or arrow keys). Opens as a
// bottom sheet on phones and under the field on desktop (see PickerPanel).
// Value is an ISO date (YYYY-MM-DD). Days before `min` or after `max` can't be
// picked. The field can look different: pass its content as children and its
// style as buttonClassName.

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { FiCalendar } from "react-icons/fi";
import PickerPanel, { isMobileViewport } from "@/components/PickerPanel";
import { MONTH_NAMES } from "@/lib/months";

const ITEM = 44; // px per wheel row
const VISIBLE = 5; // rows shown; the middle one is selected

type Parts = { y: number; m: number; d: number };

const pad = (n: number) => String(n).padStart(2, "0");
const toIso = ({ y, m, d }: Parts) => `${y}-${pad(m)}-${pad(d)}`;
const fromIso = (iso: string): Parts => ({ y: +iso.slice(0, 4), m: +iso.slice(5, 7), d: +iso.slice(8, 10) });
const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const todayIso = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date());

function longLabel(iso: string) {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("id-ID", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

type WheelItem = { value: number; label: string; disabled?: boolean };

function Wheel({
  items,
  value,
  onChange,
  label,
  className = "",
}: {
  items: WheelItem[];
  value: number;
  onChange: (v: number) => void;
  label: string;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const index = Math.max(0, items.findIndex((i) => i.value === value));
  const [live, setLive] = useState(index); // row under the highlight while scrolling
  const [shown, setShown] = useState(index);
  if (shown !== index) {
    // The value changed (scroll settled, or clamped from outside): sync the highlight.
    setShown(index);
    setLive(index);
  }

  // Follow the value when it changes from outside (e.g. day clamped to 30).
  useLayoutEffect(() => {
    const el = ref.current;
    if (el && Math.round(el.scrollTop / ITEM) !== index) el.scrollTop = index * ITEM;
  }, [index]);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  // Snap to the nearest enabled row once scrolling settles.
  function settle() {
    const el = ref.current;
    if (!el) return;
    let i = Math.min(items.length - 1, Math.max(0, Math.round(el.scrollTop / ITEM)));
    if (items[i]?.disabled) {
      const enabled = items.map((it, k) => (it.disabled ? -1 : k)).filter((k) => k >= 0);
      i = enabled.reduce((best, k) => (Math.abs(k - i) < Math.abs(best - i) ? k : best), enabled[0] ?? 0);
      el.scrollTo({ top: i * ITEM, behavior: "smooth" });
    }
    if (items[i] && items[i].value !== value) onChange(items[i].value);
  }

  function onScroll() {
    const el = ref.current;
    if (!el) return;
    setLive(Math.min(items.length - 1, Math.max(0, Math.round(el.scrollTop / ITEM))));
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(settle, 110);
  }

  function step(delta: number) {
    let i = index + delta;
    while (items[i]?.disabled) i += delta;
    if (items[i]) onChange(items[i].value);
  }

  function onKey(e: KeyboardEvent) {
    if (e.key === "ArrowDown") step(1);
    else if (e.key === "ArrowUp") step(-1);
    else return;
    e.preventDefault();
  }

  return (
    <div
      ref={ref}
      role="listbox"
      aria-label={label}
      tabIndex={0}
      onScroll={onScroll}
      onKeyDown={onKey}
      style={{ height: ITEM * VISIBLE, paddingBlock: ITEM * ((VISIBLE - 1) / 2) }}
      className={`relative z-10 snap-y snap-mandatory overflow-y-scroll overscroll-contain rounded-xl outline-none [scrollbar-width:none] focus-visible:ring-2 focus-visible:ring-terracotta/40 [&::-webkit-scrollbar]:hidden ${className}`}
    >
      {items.map((it, i) => {
        const dist = Math.abs(i - live);
        return (
          <div
            key={it.value}
            role="option"
            aria-selected={i === index}
            aria-disabled={it.disabled}
            onClick={() => !it.disabled && ref.current?.scrollTo({ top: i * ITEM, behavior: "smooth" })}
            style={{ height: ITEM }}
            className={`flex snap-center items-center justify-center truncate px-1 text-center transition-[opacity,transform] duration-100 select-none ${
              it.disabled ? "cursor-not-allowed" : "cursor-pointer"
            } ${dist === 0 ? "text-[17px] font-semibold" : dist === 1 ? "scale-95 text-base" : "scale-90 text-sm"} ${
              it.disabled ? "text-ink/15 line-through" : dist === 0 ? "text-ink" : dist === 1 ? "text-ink/55" : "text-ink/30"
            }`}
          >
            {it.label}
          </div>
        );
      })}
    </div>
  );
}

type Props = {
  value: string; // YYYY-MM-DD
  onChange: (iso: string) => void;
  label: string;
  min?: string; // earliest selectable date
  max?: string; // latest selectable date
  minYear: number;
  maxYear: number;
  disabled?: boolean;
  className?: string;
  buttonClassName?: string; // instead of the standard field
  children?: ReactNode; // instead of the short date and the calendar icon
};

export default function DatePicker({ value, onChange, label, min, max, minYear, maxYear, disabled, className = "", buttonClassName, children }: Props) {
  const [open, setOpen] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [draft, setDraft] = useState<Parts>(() => fromIso(value));
  const buttonRef = useRef<HTMLButtonElement>(null);

  const firstYear = min ? Math.max(minYear, +min.slice(0, 4)) : minYear;
  const lastYear = max ? Math.min(maxYear, +max.slice(0, 4)) : maxYear;
  const maxParts = max ? fromIso(max) : null;

  // Clamp a date into the allowed range and to a real day of its month.
  const clamp = useCallback(
    (p: Parts): Parts => {
      const y = Math.min(Math.max(p.y, firstYear), lastYear);
      let m = p.m;
      if (maxParts && y === maxParts.y) m = Math.min(m, maxParts.m);
      let d = Math.min(p.d, daysIn(y, m));
      if (maxParts && y === maxParts.y && m === maxParts.m) d = Math.min(d, maxParts.d);
      return min && toIso({ y, m, d }) < min ? fromIso(min) : { y, m, d };
    },
    [firstYear, lastYear, maxParts, min]
  );

  function show() {
    if (disabled) return;
    setDraft(clamp(fromIso(value)));
    setSheet(isMobileViewport());
    setOpen(true);
  }

  const close = useCallback(() => {
    setOpen(false);
    buttonRef.current?.focus({ preventScroll: true });
  }, []);

  function confirm(parts = draft) {
    const iso = toIso(clamp(parts));
    if (iso !== value) onChange(iso);
    close();
  }

  const set = (patch: Partial<Parts>) => setDraft((p) => clamp({ ...p, ...patch }));

  const afterMax = (y: number, m: number, d?: number) =>
    !!maxParts && toIso({ y, m, d: d ?? 1 }) > (d === undefined ? toIso({ ...maxParts, d: 1 }) : max!);

  const beforeMin = (y: number, m: number, d?: number) =>
    !!min && (d === undefined ? toIso({ y, m, d: 1 }).slice(0, 7) < min.slice(0, 7) : toIso({ y, m, d }) < min);

  const days: WheelItem[] = Array.from({ length: daysIn(draft.y, draft.m) }, (_, i) => ({
    value: i + 1,
    label: String(i + 1),
    disabled: afterMax(draft.y, draft.m, i + 1) || beforeMin(draft.y, draft.m, i + 1),
  }));
  const months: WheelItem[] = MONTH_NAMES.map((name, i) => ({
    value: i + 1,
    label: sheet ? name : name.slice(0, 3),
    disabled: afterMax(draft.y, i + 1) || beforeMin(draft.y, i + 1),
  }));
  const years: WheelItem[] = Array.from({ length: lastYear - firstYear + 1 }, (_, i) => ({
    value: firstYear + i,
    label: String(firstYear + i),
  }));

  const today = todayIso();
  const todayAllowed = (!max || today <= max) && (!min || today >= min) && +today.slice(0, 4) >= firstYear && +today.slice(0, 4) <= lastYear;

  function onPanelKey(e: KeyboardEvent) {
    if (e.key === "Escape") {
      e.nativeEvent.stopImmediatePropagation();
      close();
    } else if (e.key === "Enter") {
      e.preventDefault();
      confirm();
    }
  }

  const footer = (
    <div className={`flex items-center gap-2 border-t border-brown/10 ${sheet ? "px-5 pt-3" : "px-3 py-2.5"}`}>
      {todayAllowed && (
        <button
          type="button"
          onClick={() => confirm(fromIso(today))}
          className={`rounded-lg px-3 font-medium text-terracotta transition hover:bg-terracotta/10 ${sheet ? "min-h-12 text-base" : "py-2 text-sm"}`}
        >
          Hari ini
        </button>
      )}
      <button type="button" onClick={close} className={`ml-auto rounded-lg px-3 text-ink/70 transition hover:bg-cream-soft ${sheet ? "min-h-12 text-base" : "py-2 text-sm"}`}>
        Batal
      </button>
      <button
        type="button"
        onClick={() => confirm()}
        className={`rounded-lg bg-terracotta font-medium text-white transition hover:bg-brown ${sheet ? "min-h-12 px-6 text-base" : "px-4 py-2 text-sm"}`}
      >
        Pilih
      </button>
    </div>
  );

  return (
    <div className={`relative min-w-0 ${className}`}>
      <button
        ref={buttonRef}
        type="button"
        disabled={disabled}
        onClick={() => (open ? close() : show())}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`${label}: ${longLabel(value)}`}
        className={buttonClassName ?? `flex min-h-11 w-full min-w-0 cursor-pointer items-center gap-2 rounded-lg border bg-cream-soft px-3 py-2 text-left text-sm max-md:min-h-13 max-md:rounded-xl max-md:text-base text-ink outline-none transition hover:border-brown/40 focus-visible:border-terracotta disabled:cursor-not-allowed disabled:opacity-60 ${
          open ? "border-terracotta" : "border-brown/20"
        }`}
      >
        {children ?? (
          <>
            <span className="min-w-0 flex-1 truncate">{longLabel(value)}</span>
            <FiCalendar className="shrink-0 text-ink/50" aria-hidden />
          </>
        )}
      </button>

      {open && (
        <PickerPanel anchorRef={buttonRef} sheet={sheet} title={label} onClose={close} minWidth={300} footer={footer}>
          <div onKeyDown={onPanelKey} className={`relative ${sheet ? "px-4 pb-3" : "p-3"}`}>
            {/* Highlight band behind the selected row. */}
            <div
              aria-hidden
              className={`pointer-events-none absolute inset-x-3 rounded-xl bg-cream-soft ${sheet ? "inset-x-4" : ""}`}
              style={{ top: `calc(${sheet ? "0px" : "0.75rem"} + ${ITEM * 2}px)`, height: ITEM }}
            />
            {/* Fade the rows towards the edges. */}
            <div className="relative grid grid-cols-[1fr_1.6fr_1.2fr] gap-1 mask-[linear-gradient(to_bottom,transparent,black_30%,black_70%,transparent)]">
              <Wheel label="Tanggal" items={days} value={draft.d} onChange={(d) => set({ d })} />
              <Wheel label="Bulan" items={months} value={draft.m} onChange={(m) => set({ m })} />
              <Wheel label="Tahun" items={years} value={draft.y} onChange={(y) => set({ y })} />
            </div>
          </div>
        </PickerPanel>
      )}
    </div>
  );
}
