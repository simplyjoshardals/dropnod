import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/previews";

export const dynamic = "force-static";

/**
 * Nothing is blocked, on purpose (DECISIONS 055). A blocked card page could not be read, so its `noindex` would never
 * be seen, and link preview bots that obey this file could stop showing the WhatsApp picture.
 */
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", allow: "/" }, sitemap: `${SITE_URL}/sitemap.xml` };
}
