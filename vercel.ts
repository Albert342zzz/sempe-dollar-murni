// Vercel settings for both projects built from this repository. The demo
// project sets DEMO_MODE=true; production doesn't. One file for both, so the
// demo branch can be merged to production without anything to change by hand.

import type { VercelConfig } from "@vercel/config/v1";

const demo = process.env.DEMO_MODE === "true";

export const config: VercelConfig = {
  // Run next to the database: the demo one is in Tokyo, production in Singapore.
  regions: [demo ? "hnd1" : "sin1"],
  // Nightly wipe and reseed of the demo data (02:00 WIB).
  ...(demo && { crons: [{ path: "/api/demo/reset", schedule: "0 19 * * *" }] }),
};
