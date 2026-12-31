"use client";

// The floating part of a custom picker (Select, DatePicker):
//   • desktop: a panel anchored under the field, or above it when there is no
//     room below; fixed-positioned so modals and overflow:hidden cards can't
//     clip it
//   • phone: a bottom sheet with a backdrop and a title
// Closes on outside click, Escape (handled by the picker), resize, and when
// the page scrolls under a desktop panel.

import { useEffect, useLayoutEffect, useRef, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { FiX } from "react-icons/fi";

export const MOBILE_QUERY = "(max-width: 639px)";

export const isMobileViewport = () => typeof window !== "undefined" && window.matchMedia(MOBILE_QUERY).matches;

type Props = {
  anchorRef: RefObject<HTMLElement | null>;
  sheet: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  minWidth?: number; // desktop panel width at least this (px)
  footer?: ReactNode;
};

export default function PickerPanel({ anchorRef, sheet, title, onClose, children, minWidth = 176, footer }: Props) {
  const panelRef = useRef<HTMLDivElement>(null);

  // Desktop: measure, then place below (or above) the anchor, inside the
  // viewport. Written straight to the element before paint (no re-render).
  useLayoutEffect(() => {
    if (sheet) return;
    const el = panelRef.current;
    const anchor = anchorRef.current?.getBoundingClientRect();
    if (!el || !anchor) return;
    const gap = 6;
    const width = Math.max(anchor.width, minWidth);
    el.style.width = `${width}px`;
    const height = el.getBoundingClientRect().height;
    const below = window.innerHeight - anchor.bottom - gap;
    const top = below >= height || anchor.top < height ? anchor.bottom + gap : anchor.top - gap - height;
    el.style.left = `${Math.min(Math.max(8, anchor.left), window.innerWidth - width - 8)}px`;
    el.style.top = `${Math.max(8, top)}px`;
    el.style.visibility = "visible";
  }, [sheet, anchorRef, minWidth]);

  useEffect(() => {
    const inside = (t: EventTarget | null) =>
      t instanceof Node && (panelRef.current?.contains(t) || anchorRef.current?.contains(t));
    const onDown = (e: PointerEvent) => {
      if (!sheet && !inside(e.target)) onClose();
    };
    const onScroll = (e: Event) => {
      if (!sheet && !inside(e.target)) onClose();
    };
    document.addEventListener("pointerdown", onDown);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onClose);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onClose);
    };
  }, [sheet, onClose, anchorRef]);

  // Lock page scroll behind the bottom sheet.
  useEffect(() => {
    if (!sheet) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [sheet]);

  if (sheet) {
    return createPortal(
      <div className="fixed inset-0 z-70 flex flex-col justify-end">
        <button type="button" aria-label="Tutup" onClick={onClose} className="absolute inset-0 bg-ink/40" />
        <div
          ref={panelRef}
          className="relative rounded-t-3xl bg-cream pb-[max(0.5rem,env(safe-area-inset-bottom))] shadow-2xl"
        >
          <div className="mx-auto mt-2.5 h-1.5 w-10 rounded-full bg-brown/20" aria-hidden />
          <div className="flex items-center justify-between px-5 pb-2 pt-3">
            <h2 className="text-base font-semibold text-ink">{title}</h2>
            <button type="button" onClick={onClose} className="-mr-2 rounded-full p-2 text-ink/60 hover:bg-cream-soft" aria-label="Tutup">
              <FiX className="text-lg" />
            </button>
          </div>
          {children}
          {footer}
        </div>
      </div>,
      document.body
    );
  }

  return createPortal(
    <div
      ref={panelRef}
      style={{ left: 0, top: 0, visibility: "hidden" }}
      className="fixed z-70 rounded-xl border border-brown/15 bg-cream shadow-lg shadow-brown/10"
    >
      {children}
      {footer}
    </div>,
    document.body
  );
}
