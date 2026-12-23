"use client";

// The admin assistant as a round floating button (bottom right), like the
// chat on the public site. The chat window stays open and keeps its messages
// while moving between admin pages.
//
// Layered under the phone's top and bottom bars (z-30); on phones it sits just
// above the bottom bar. Hidden on the assistant's own page, and on phones on
// the Nota screen (big buttons at the bottom) and the home (its round menus;
// the assistant is in "Semua Menu" there).

import { useState } from "react";
import { usePathname } from "next/navigation";
import { FiMessageSquare, FiX } from "react-icons/fi";
import AssistantChat from "@/components/Admin/assistant/AssistantChat";

export type AssistantConfig = { enabled: boolean; providerLabel: string | null; suggestions: string[] };

export default function AssistantFab({ config }: { config: AssistantConfig }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  // No AI set up (e.g. production before it has a key): no button at all,
  // rather than one that opens "Asisten belum aktif".
  if (!config.enabled || pathname === "/admin/assistant") return null;
  const phoneHidden = pathname === "/admin/sales" ? "max-lg:hidden" : pathname === "/admin" ? "max-md:hidden" : "";

  return (
    <div className={phoneHidden}>
      {/* Kept mounted while closed, so the conversation survives. */}
      <div
        role="dialog"
        aria-label="Asisten AI"
        aria-hidden={!open}
        inert={!open}
        className={`fixed right-3 bottom-[calc(10rem+env(safe-area-inset-bottom))] left-3 z-25 h-[min(60dvh,640px)] md:bottom-24 md:h-[min(70dvh,640px)] overflow-hidden rounded-3xl border border-brown/15 bg-cream shadow-2xl transition-all duration-300 sm:left-auto sm:right-5 sm:w-104 ${
          open ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-4 opacity-0"
        }`}
      >
        <AssistantChat {...config} variant="panel" onClose={() => setOpen(false)} />
      </div>

      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={open ? "Tutup Asisten AI" : "Buka Asisten AI"}
        aria-expanded={open}
        className="fixed right-4 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-25 flex h-14 w-14 md:right-5 md:bottom-5 cursor-pointer items-center justify-center rounded-full bg-terracotta text-white shadow-lg transition-all duration-300 hover:scale-105 hover:bg-brown active:scale-95"
      >
        <FiMessageSquare className={`absolute text-2xl transition-all duration-300 ${open ? "scale-50 rotate-90 opacity-0" : "opacity-100"}`} />
        <FiX className={`absolute text-2xl transition-all duration-300 ${open ? "opacity-100" : "scale-50 -rotate-90 opacity-0"}`} />
      </button>
    </div>
  );
}
