"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BiLogIn } from "react-icons/bi";
import { FiLogOut, FiShoppingBag, FiGrid } from "react-icons/fi";
import { createClient } from "@/lib/supabase/client";
import { ONLINE_ORDERS } from "@/lib/features";
import { useAccount } from "@/lib/use-account";

function getGreeting(): string {
  const h = new Date().getHours();
  if (h >= 4 && h < 11) return "Selamat pagi";
  if (h >= 11 && h < 15) return "Selamat siang";
  if (h >= 15 && h < 18) return "Selamat sore";
  return "Selamat malam";
}

export default function UserMenu() {
  const router = useRouter();
  const account = useAccount();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  async function logout() {
    const supabase = createClient();
    await supabase.auth.signOut();
    // Also clear admin JWT cookie so /admin is no longer accessible.
    await fetch("/api/admin/logout").catch(() => {});
    setOpen(false);
    router.refresh();
  }

  // Without online orders only the admin signs in, from the footer: visitors
  // get the same margin as on the left instead of a login box.
  if (!ONLINE_ORDERS && account.status !== "user") {
    return <span aria-hidden className="w-4 lg:w-[72px]" />;
  }

  // Account not known yet: hold the space so nothing flashes or shifts
  if (account.status === "loading") {
    return (
      <div
        aria-hidden
        className="flex h-full min-w-[60px] flex-col justify-center gap-2 border-l border-brown/20 bg-cream px-5"
      >
        <span className="h-2 w-20 animate-pulse rounded bg-brown/10" />
        <span className="h-3 w-14 animate-pulse rounded bg-brown/10" />
      </div>
    );
  }

  // Not logged in — icon-only box in the corner
  if (account.status === "guest") {
    return (
      <Link
        href="/login"
        aria-label="Masuk"
        className="group flex h-full min-w-[60px] flex-col items-center justify-center border-l border-brown/20 bg-cream px-5 transition-all duration-200 hover:bg-terracotta/10"
      >
        <BiLogIn className="text-xl text-ink/60 transition-colors duration-200 group-hover:text-terracotta" />
        <span className="mt-0.5 text-[9px] tracking-widest text-ink/40 transition-colors duration-200 group-hover:text-terracotta/70">
          MASUK
        </span>
      </Link>
    );
  }

  const { displayName, email, isAdmin } = account;
  const greeting = getGreeting();

  return (
    <div ref={ref} className="relative h-full">
      {/* Trigger: corner box with 2-line greeting */}
      <button
        onClick={() => setOpen((v) => !v)}
        aria-label="Akun"
        className="group flex h-full cursor-pointer flex-col items-start justify-center gap-0.5 border-l border-brown/20 bg-cream px-5 transition-all duration-200 hover:bg-terracotta/10 active:bg-terracotta/20"
      >
        <span className="text-[10px] leading-none text-ink/50 transition-colors duration-200 group-hover:text-terracotta/70">
          {greeting} kak,
        </span>
        <span className="text-sm font-semibold leading-none text-ink transition-colors duration-200 group-hover:text-terracotta">
          {displayName}
        </span>
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-1 w-56 rounded-2xl border border-brown/15 bg-cream p-3 text-left shadow-lg">
          <p className="truncate px-2 text-sm font-medium text-ink">
            {displayName}
          </p>
          <p className="truncate px-2 text-xs text-ink/50">{email}</p>

          <div className="my-2 border-t border-brown/10" />

          {isAdmin && (
            <Link
              href="/admin"
              onClick={() => setOpen(false)}
              className="flex w-full items-center gap-2 rounded-xl px-2 py-2 text-sm font-medium text-terracotta transition hover:bg-cream-soft"
            >
              <FiGrid /> Dashboard Admin
            </Link>
          )}

          {ONLINE_ORDERS && !isAdmin && (
            <Link
              href="/my-orders"
              onClick={() => setOpen(false)}
              className="flex w-full items-center gap-2 rounded-xl px-2 py-2 text-sm text-ink/80 transition hover:bg-cream-soft"
            >
              <FiShoppingBag /> Pesanan Saya
            </Link>
          )}
          <button
            onClick={logout}
            className="flex w-full cursor-pointer items-center gap-2 rounded-xl px-2 py-2 text-sm text-ink/80 transition hover:bg-cream-soft"
          >
            <FiLogOut /> Keluar
          </button>
        </div>
      )}
    </div>
  );
}
