// Where to go after signing in, from the address (?next=) or a cookie: only a
// path on this site. Anything else ("https://…", "//…", "@evil.com") could
// send a visitor who just signed in to a look-alike page.

const BASE = "http://site.invalid";

export function safePath(next: string | null | undefined, fallback = "/"): string {
  if (!next || !next.startsWith("/")) return fallback;
  try {
    const url = new URL(next, BASE);
    if (url.origin !== BASE) return fallback;
    const path = url.pathname + url.search + url.hash;
    // "/.//evil.com" normalises to "//evil.com", which is another site.
    return path.startsWith("//") ? fallback : path;
  } catch {
    return fallback;
  }
}

// Remembers ?next= while Google's sign-in page is open.
export const NEXT_COOKIE = "login_next";
