"use client";

// The admin assistant as a round floating button (bottom right), like the
// chat on the public site. The chat window stays open and keeps its messages
// while moving between admin pages.
//
// Layered under the phone's top and bottom bars (z-30); on phones it sits just
// above the bottom bar. Hidden on the assistant's own page, and on phones on
// the Nota and new expense screens (big buttons at the bottom), the home and "Semua Menu" (the
// assistant has its own tile there).

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { FiMessageSquare, FiX } from "react-icons/fi";
import Spinner from "@/components/Spinner";

// Loaded on first use: most page visits never open it.
const AssistantChat = dynamic(() => import("@/components/Admin/assistant/AssistantChat"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full items-center justify-center text-terracotta">
      <Spinner className="h-8 w-8" />
    </div>
  ),
});

export type AssistantConfig = { enabled: boolean; providerLabel: string | null; suggestions: string[] };

export default function AssistantFab({ config }: { config: AssistantConfig }) {
  const [open, setOpen] = useState(false);
  const [used, setUsed] = useState(false);
  const pathname = usePathname();
  // Phones: step aside while reading down a list, come back on scrolling up.
  const [aside, setAside] = useState(false);
  useEffect(() => {
    let last = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      if (Math.abs(y - last) < 12) return;
      setAside(y > last && y > 80);
      last = y;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  // No AI set up (e.g. production before it has a key): no button at all,
  // rather than one that opens "Asisten belum aktif".
  if (!config.enabled || pathname === "/admin/assistant") return null;
  const phoneHidden = pathname === "/admin/sales" ? "max-lg:hidden" : ["/admin", "/admin/menu", "/admin/cashbook/new"].includes(pathname) ? "max-md:hidden" : "";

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
        {used && <AssistantChat {...config} variant="panel" onClose={() => setOpen(false)} />}
      </div>

      <button
        type="button"
        onClick={() => {
          setUsed(true);
          setOpen((o) => !o);
        }}
        aria-label={open ? "Tutup Asisten AI" : "Buka Asisten AI"}
        aria-expanded={open}
        className={`fixed right-4 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-25 flex h-14 w-14 md:right-5 md:bottom-5 cursor-pointer items-center justify-center rounded-full bg-terracotta text-white shadow-lg transition-all duration-300 hover:scale-105 hover:bg-brown active:scale-95 ${aside && !open ? "max-md:pointer-events-none max-md:translate-y-6 max-md:opacity-0" : ""}`}
      >
        <FiMessageSquare className={`absolute text-2xl transition-all duration-300 ${open ? "scale-50 rotate-90 opacity-0" : "opacity-100"}`} />
        <FiX className={`absolute text-2xl transition-all duration-300 ${open ? "opacity-100" : "scale-50 -rotate-90 opacity-0"}`} />
      </button>
    </div>
  );
}
