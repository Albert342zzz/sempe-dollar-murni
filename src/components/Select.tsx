"use client";

// Themed replacement for <select>, sized for touch. The list opens under the
// field on desktop and as a bottom sheet on phones (see PickerPanel).
// Keyboard: ↑/↓, Home/End, Enter/Space to pick, Esc to close, letters jump.

import { useCallback, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { FiCheck, FiChevronDown } from "react-icons/fi";
import PickerPanel, { isMobileViewport } from "@/components/PickerPanel";

export type SelectOption = { value: string; label: string; hint?: string };

type Variant = "field" | "pill" | "compact";

type Props = {
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  label: string; // accessible name, also the bottom-sheet title
  placeholder?: string; // shown while no option is selected
  required?: boolean; // blocks form submit while nothing is selected
  disabled?: boolean;
  variant?: Variant;
  wrap?: boolean; // long labels in full on more lines, e.g. shop names
  className?: string; // wrapper (width, flex)
};

const TRIGGER: Record<Variant, string> = {
  field: "min-h-11 rounded-lg bg-cream-soft px-3 py-2 text-sm max-md:min-h-13 max-md:rounded-xl max-md:text-base",
  pill: "min-h-10 rounded-full bg-cream px-4 py-1.5 text-sm",
  compact: "min-h-8 rounded-lg bg-cream px-2.5 py-1 text-xs",
};

export default function Select({
  value,
  onChange,
  options,
  label,
  placeholder = "Pilih…",
  required,
  disabled,
  variant = "field",
  wrap = false,
  className = "",
}: Props) {
  const text = wrap ? "[overflow-wrap:anywhere]" : "truncate";
  const id = useId();
  const [open, setOpen] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [active, setActive] = useState(0);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const selectedIndex = options.findIndex((o) => o.value === value);
  const selected = options[selectedIndex];

  function show() {
    if (disabled || options.length === 0) return;
    setSheet(isMobileViewport());
    setActive(Math.max(0, selectedIndex));
    setOpen(true);
  }

  const close = useCallback((focus = true) => {
    setOpen(false);
    if (focus) buttonRef.current?.focus({ preventScroll: true });
  }, []);
  const closeQuietly = useCallback(() => close(false), [close]);

  function pick(index: number) {
    const option = options[index];
    if (option && option.value !== value) onChange(option.value);
    close();
  }

  // Focus the list and keep the active option in view (scrolls the list only).
  useLayoutEffect(() => {
    const list = listRef.current;
    if (!open || !list) return;
    list.focus({ preventScroll: true });
    const el = list.querySelector<HTMLElement>(`[data-index="${active}"]`);
    if (!el) return;
    if (el.offsetTop < list.scrollTop) list.scrollTop = el.offsetTop - 6;
    else if (el.offsetTop + el.offsetHeight > list.scrollTop + list.clientHeight)
      list.scrollTop = el.offsetTop + el.offsetHeight - list.clientHeight + 6;
  }, [open, active, sheet]);

  function onListKey(e: KeyboardEvent) {
    const last = options.length - 1;
    if (e.key === "ArrowDown") setActive((i) => Math.min(last, i + 1));
    else if (e.key === "ArrowUp") setActive((i) => Math.max(0, i - 1));
    else if (e.key === "Home") setActive(0);
    else if (e.key === "End") setActive(last);
    else if (e.key === "Enter" || e.key === " ") pick(active);
    else if (e.key === "Escape") {
      // Don't let an open modal close too.
      e.nativeEvent.stopImmediatePropagation();
      close();
    } else if (e.key === "Tab") {
      close(false);
      return;
    } else if (e.key.length === 1) {
      const ch = e.key.toLowerCase();
      const order = [...options.keys()].map((k) => (active + 1 + k) % options.length);
      const hit = order.find((i) => options[i].label.toLowerCase().startsWith(ch));
      if (hit === undefined) return;
      setActive(hit);
    } else return;
    e.preventDefault();
  }

  function onButtonKey(e: KeyboardEvent) {
    if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) {
      e.preventDefault();
      show();
    }
  }

  return (
    <div className={`relative min-w-0 ${className}`}>
      <button
        ref={buttonRef}
        type="button"
        disabled={disabled}
        onClick={() => (open ? close() : show())}
        onKeyDown={onButtonKey}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? `${id}-list` : undefined}
        aria-label={selected ? `${label}: ${selected.label}` : label}
        className={`flex w-full min-w-0 cursor-pointer items-center gap-2 border text-left text-ink outline-none transition hover:border-brown/40 focus-visible:border-terracotta disabled:cursor-not-allowed disabled:opacity-60 ${
          TRIGGER[variant]
        } ${open ? "border-terracotta" : "border-brown/20"}`}
      >
        <span className={`min-w-0 flex-1 ${text} ${selected ? "" : "text-ink/45"}`}>{selected?.label ?? placeholder}</span>
        <FiChevronDown className={`shrink-0 text-ink/50 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
      </button>

      {/* Lets the browser's own "please fill in" check cover this field. */}
      {required && (
        <input
          tabIndex={-1}
          aria-hidden
          required
          value={selected ? value : ""}
          onChange={() => {}}
          onFocus={() => buttonRef.current?.focus()}
          className="pointer-events-none absolute inset-x-0 bottom-0 h-px w-full opacity-0"
        />
      )}

      {open && (
        <PickerPanel anchorRef={buttonRef} sheet={sheet} title={label} onClose={closeQuietly}>
          <ul
            ref={listRef}
            id={`${id}-list`}
            role="listbox"
            tabIndex={-1}
            aria-label={label}
            aria-activedescendant={`${id}-opt-${active}`}
            onKeyDown={onListKey}
            className={`overflow-y-auto overscroll-contain outline-none ${sheet ? "max-h-[60vh] px-2 pb-2" : "max-h-72 p-1.5"}`}
          >
            {options.map((o, i) => {
              const isSelected = o.value === value;
              return (
                <li
                  key={o.value}
                  id={`${id}-opt-${i}`}
                  data-index={i}
                  role="option"
                  aria-selected={isSelected}
                  onPointerEnter={() => setActive(i)}
                  onClick={() => pick(i)}
                  className={`flex cursor-pointer items-center gap-3 rounded-xl transition-colors ${
                    sheet ? "min-h-13 px-4 py-3 text-base" : "min-h-10 px-3 py-2 text-sm"
                  } ${i === active ? "bg-cream-soft" : ""} ${isSelected ? "font-semibold text-terracotta" : "text-ink"}`}
                >
                  <span className={`min-w-0 flex-1 ${text}`}>{o.label}</span>
                  {o.hint && <span className={`shrink-0 font-normal text-ink/50 ${sheet ? "text-sm" : "text-xs"}`}>{o.hint}</span>}
                  <FiCheck className={`shrink-0 ${isSelected ? "opacity-100" : "opacity-0"}`} aria-hidden />
                </li>
              );
            })}
          </ul>
        </PickerPanel>
      )}
    </div>
  );
}
