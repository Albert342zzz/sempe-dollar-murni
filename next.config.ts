import type { NextConfig } from "next";

// The demo may record sales dated after today (to try out next year's books);
// production may not. ALLOW_FUTURE_ENTRY overrides this for local testing.
const allowFutureEntry = (process.env.ALLOW_FUTURE_ENTRY ?? process.env.DEMO_MODE) === "true";

// Sent with every response. No other site may show ours in a frame (a hidden
// frame could trick a signed-in admin into clicking), and the browser may not
// guess file types or pass full addresses on to other sites.
const securityHeaders = [
  { key: "Content-Security-Policy", value: "frame-ancestors 'self'; base-uri 'self'; object-src 'none'" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  headers: async () => [{ source: "/:path*", headers: securityHeaders }],
  env: { NEXT_PUBLIC_ALLOW_FUTURE_ENTRY: String(allowFutureEntry) },
  experimental: {
    // Uploads go through Server Actions (gallery photos <=3MB, report Excel <=5MB).
    // The 1MB default is too small.
    serverActions: { bodySizeLimit: "6mb" },
    // Going back to a page seen in the last 30 seconds shows it at once. Saving
    // anything (router.refresh / revalidatePath) clears these copies.
    staleTimes: { dynamic: 30 },
  },
  // The invoice image route reads its fonts and the logo from disk at runtime;
  // make sure they are shipped with that function on Vercel.
  outputFileTracingIncludes: {
    "/api/admin/sales/invoice/*": ["src/assets/fonts/plus-jakarta-sans/*.woff", "public/images/logo/dollar-wijen-murni.svg"],
  },
  images: {
    // Allow all local images (as by default) but with any query string —
    // gallery photos are served from /api/gallery/[id]?v=... (cache-bust).
    // `search` is intentionally omitted so any query string is allowed.
    localPatterns: [{ pathname: "/**" }],
  },
};

export default nextConfig;
