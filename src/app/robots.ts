import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      // Anyone can read this file, so it doesn't name the admin area: that
      // redirects to /login, which asks not to be indexed.
      disallow: ["/api", "/cart", "/my-orders", "/complete-profile"],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
