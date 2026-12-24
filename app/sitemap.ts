import type { MetadataRoute } from "next";
import { GUIDES } from "@/lib/guides";
import { SITE_URL } from "@/lib/previews";

export const dynamic = "force-static";

/** Only the public pages, with the trailing slash the site serves them at. Card pages never go here; guides come from lib/guides. */
export default function sitemap(): MetadataRoute.Sitemap {
  return ["/", "/new/", "/privacy/", ...GUIDES.map((guide) => guide.path)].map((path) => ({ url: `${SITE_URL}${path}` }));
}
