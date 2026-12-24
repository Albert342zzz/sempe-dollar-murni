"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";
import { FiX } from "react-icons/fi";

// Simple modal rendered via a portal to document.body (so it escapes any
// overflow/transform container), with a blurred overlay and a close button.
// On phones it is a sheet from the bottom of the screen, in thumb reach.
// Set `dismissable` = false to prevent closing during work (e.g. while uploading).
export default function Modal({
  title,
  icon,
  onClose,
  children,
  dismissable = true,
}: {
  title: string;
  icon?: React.ReactNode;
  onClose: () => void;
  children: React.ReactNode;
  dismissable?: boolean;
}) {
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape" && dismissable) onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose, dismissable]);

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm max-md:items-end max-md:p-0"
      onClick={() => dismissable && onClose()}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-brown/15 bg-cream p-5 shadow-2xl max-md:max-w-none max-md:rounded-t-3xl max-md:rounded-b-none max-md:border-0 max-md:bg-cream-soft max-md:pt-0 max-md:pb-[max(1.25rem,env(safe-area-inset-bottom))] md:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 max-md:sticky max-md:top-0 max-md:z-10 max-md:-mx-5 max-md:bg-cream-soft max-md:px-5 max-md:py-3">
          {icon && (
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-terracotta/10 text-terracotta">
              {icon}
            </span>
          )}
          <h2 className="min-w-0 flex-1 text-lg font-semibold text-ink [overflow-wrap:anywhere] max-md:text-xl">{title}</h2>
          <button
            onClick={() => dismissable && onClose()}
            disabled={!dismissable}
            aria-label="Tutup"
            type="button"
            className="tap rounded-lg p-1.5 text-ink/40 transition max-md:rounded-full max-md:bg-cream max-md:text-ink/70 hover:bg-cream-soft hover:text-ink disabled:opacity-40"
          >
            <FiX />
          </button>
        </div>
        <div className="mt-5 max-md:mt-2">{children}</div>
      </div>
    </div>,
    document.body
  );
}
