"use client";

// Less-used buttons of a card. Phones: folded behind one quiet "Pilihan lain"
// row so a list of cards stays calm; from `md` up they are always visible.

import { useState, type ReactNode } from "react";
import { FiChevronDown } from "react-icons/fi";

export default function MoreActions({ children, label = "Pilihan lain", className = "" }: { children: ReactNode; label?: string; className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={className}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex min-h-11 w-full items-center gap-2 text-left text-base font-medium text-terracotta md:hidden"
      >
        {label}
        <FiChevronDown className={`text-lg transition ${open ? "rotate-180" : ""}`} aria-hidden />
      </button>
      <div className={`${open ? "grid" : "hidden"} gap-2 pt-1 max-md:[&>button]:w-full md:flex md:flex-wrap md:items-center md:pt-0`}>{children}</div>
    </div>
  );
}
