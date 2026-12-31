// Features that are built but switched off for now.

// Ordering on the website: cart, customer accounts, "Pesanan Saya", and the
// admin's "Pesanan" menu. Off since December 2026: orders only come in through
// WhatsApp, from regular customers and around Temanggung, because orders from
// everywhere would be more than the business can handle. The code and the
// Order tables stay; the WhatsApp agent (docs/ai/roadmap.md, phase 9) will
// bring "Pesanan" back. Customer accounts need Supabase Auth, which production
// doesn't have (lib/login-provider.ts).
export const ONLINE_ORDERS: boolean = false;

// For someone who signs in without being an admin while it is off.
export const ADMIN_ONLY_MESSAGE = "Halaman masuk ini hanya untuk admin. Untuk memesan, silakan lewat WhatsApp.";

const HELD_PATHS: Record<string, string> = {
  "/cart": "/product",
  "/my-orders": "/product",
  "/register": "/product",
  "/admin/orders": "/admin",
};

// Where a page of a switched-off feature sends its visitors (old links,
// bookmarks), or null when the page is open.
export function heldRedirect(pathname: string, on = ONLINE_ORDERS): string | null {
  if (on) return null;
  const held = Object.keys(HELD_PATHS).find((p) => pathname === p || pathname.startsWith(`${p}/`));
  return held ? HELD_PATHS[held] : null;
}
