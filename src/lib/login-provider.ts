// Who checks the Google account of someone signing in.
//
// With NEXT_PUBLIC_SUPABASE_URL set (the demo): Supabase Auth. Without it
// (production, which has no Supabase): the site asks Google itself, see
// lib/google-login.ts and app/auth/google. Only admins can sign in then;
// customer accounts (lib/features.ts, ONLINE_ORDERS) still need Supabase.
export const SUPABASE_LOGIN = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL);

// Where the button "Masuk dengan Google" goes without Supabase. Always on the
// site's own address: Google sends people back to that one, and the cookie
// that remembers the attempt has to be there too (not on www. or a preview).
export function googleLoginUrl(next: string, site = process.env.NEXT_PUBLIC_SITE_URL): string {
  const path = `/auth/google${next ? `?next=${encodeURIComponent(next)}` : ""}`;
  return site ? new URL(path, site).toString() : path;
}
