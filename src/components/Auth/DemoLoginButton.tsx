"use client";

// "Masuk sebagai Admin Demo": a plain form post (it works without JavaScript)
// that says it is working from the first tap until the admin page shows, so
// nobody taps it again.

import { useEffect, useState } from "react";
import Spinner from "@/components/Spinner";

export default function DemoLoginButton() {
  const [loading, setLoading] = useState(false);

  // Coming back with the browser's back button can restore this page as it was
  // left (still "loading"): make the button usable again.
  useEffect(() => {
    const reset = (e: PageTransitionEvent) => e.persisted && setLoading(false);
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, []);

  return (
    <form
      action="/api/demo/login"
      method="post"
      className="mt-8"
      onSubmit={(e) => {
        if (loading) e.preventDefault(); // a second tap
        else setLoading(true);
      }}
    >
      <button
        type="submit"
        aria-disabled={loading}
        className={`flex min-h-12 w-full items-center justify-center gap-3 rounded-full bg-terracotta px-6 py-3 text-base font-semibold text-cream shadow-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-terracotta ${
          loading ? "cursor-wait opacity-80" : "hover:bg-brown"
        }`}
      >
        {loading && <Spinner className="h-5 w-5" />}
        {loading ? "Sedang masuk…" : "Masuk sebagai Admin Demo"}
      </button>
      <p aria-live="polite" className="mt-2 text-center text-xs text-ink/50">
        {loading ? "Tunggu sebentar, halaman admin sedang dibuka." : "Tanpa daftar. Semua data di sini contoh dan direset setiap malam."}
      </p>
    </form>
  );
}
