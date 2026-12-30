"use client";

import { useState } from "react";
import { FaGoogle } from "react-icons/fa";
import { SUPABASE_LOGIN, googleLoginUrl } from "@/lib/login-provider";
import { createClient } from "@/lib/supabase/client";
import { NEXT_COOKIE, safePath } from "@/lib/safe-path";

export default function LoginForm() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function signInWithGoogle() {
    setError(null);
    setLoading(true);
    const next = safePath(new URLSearchParams(window.location.search).get("next"), "");
    if (!SUPABASE_LOGIN) {
      window.location.assign(googleLoginUrl(next));
      return;
    }
    // Kept in a cookie, not in redirectTo: Supabase only accepts the exact
    // callback address it was given.
    if (next) document.cookie = `${NEXT_COOKIE}=${encodeURIComponent(next)}; path=/; max-age=600; samesite=lax`;
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    });
    if (error) {
      setError(error.message);
      setLoading(false);
    }
  }

  return (
    <div className="space-y-4">
      {error && <p className="text-sm text-terracotta">{error}</p>}

      <button
        type="button"
        onClick={signInWithGoogle}
        disabled={loading}
        className="group flex w-full cursor-pointer items-center justify-center gap-2 rounded-full border border-brown/20 px-6 py-3 text-sm text-ink transition-all duration-200 enabled:hover:border-terracotta enabled:hover:bg-terracotta enabled:hover:text-white enabled:hover:shadow-md enabled:active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
      >
        <FaGoogle className="text-base text-terracotta transition-colors duration-200 group-enabled:group-hover:text-white" />
        {loading ? "Mengalihkan ke Google..." : "Masuk dengan Google"}
      </button>
    </div>
  );
}
