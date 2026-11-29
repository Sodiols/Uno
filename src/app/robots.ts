import type { MetadataRoute } from "next";
import { site } from "@/config/site";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        // Per-user, per-match and API routes have nothing to index.
        disallow: ["/api/", "/auth/", "/game/", "/room/", "/profile", "/settings", "/reset-password", "/contact/thanks", "/dev/"],
      },
    ],
    sitemap: `${site.url}/sitemap.xml`,
    host: site.url,
  };
}
