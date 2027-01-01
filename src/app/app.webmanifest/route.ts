// A route instead of Next's app/manifest.ts, which would also offer the admin
// app on every page of the public website. Only admin/layout.tsx links here.

import { isDemoMode } from "@/lib/demo/guard";
import { appManifest } from "@/lib/pwa-app";

// Read DEMO_MODE when asked, like the admin layout, not at build time.
export const dynamic = "force-dynamic";

export function GET() {
  return Response.json(appManifest(isDemoMode()), {
    headers: { "Content-Type": "application/manifest+json" },
  });
}
