import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { metadata as customer } from "@/app/c/page";
import { metadata as create } from "@/app/new/page";
import { metadata as site } from "@/app/layout";
import Home, { metadata as home } from "@/app/page";
import { metadata as privacy } from "@/app/privacy/page";
import { metadata as rider } from "@/app/r/page";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { metadata as seller } from "@/app/v/page";

// The layout loads its fonts through Next's compiler, which tests do not run.
vi.mock("next/font/local", () => ({ default: () => ({ variable: "" }) }));

describe("what search engines are told", () => {
  it("every page carries Google's proof that the site is ours", () => {
    expect(site.verification).toEqual({ google: "ALZDGDk04I4lwp05i-vyzoPomGvw_gNkJlKahVrXFPs" });
  });

  it("the sitemap lists the public pages only", () => {
    expect(sitemap().map((entry) => entry.url)).toEqual([
      "https://dropnod.pages.dev/",
      "https://dropnod.pages.dev/new/",
      "https://dropnod.pages.dev/privacy/",
      "https://dropnod.pages.dev/guides/what-to-send-your-rider/",
      "https://dropnod.pages.dev/guides/stop-wasted-trips/",
    ]);
  });

  it("robots allows everything and names the sitemap, so noindex on card pages can be read", () => {
    expect(robots()).toEqual({ rules: { userAgent: "*", allow: "/" }, sitemap: "https://dropnod.pages.dev/sitemap.xml" });
  });

  it("each public page names its one address", () => {
    expect([home, create, privacy].map((page) => page.alternates?.canonical)).toEqual(["/", "/new/", "/privacy/"]);
    expect(home.title).toBe("DropNod | Free delivery pass for online sellers");
  });

  it("card pages are noindex in the page and the header, with no canonical address", () => {
    // A Windows checkout gives the file CRLF line endings.
    const headers = readFileSync("public/_headers", "utf8").replace(/\r\n/g, "\n");
    for (const [path, page] of [["c", customer], ["r", rider], ["v", seller]] as const) {
      expect(page.robots).toEqual({ index: false, follow: false });
      expect(page.alternates).toBeUndefined();
      expect(headers).toContain(`/${path}/*\n  X-Robots-Tag: noindex, nofollow`);
    }
  });

  it("the home page carries structured data: the site's name, and a free web app", () => {
    const json = renderToStaticMarkup(<Home />).match(/<script type="application\/ld\+json">(.*?)<\/script>/)?.[1];
    expect(JSON.parse(json ?? "null")).toMatchObject([
      { "@type": "WebSite", name: "DropNod", alternateName: "dropnod.pages.dev", url: "https://dropnod.pages.dev/" },
      { "@type": "WebApplication", name: "DropNod", offers: { price: "0" } },
    ]);
  });
});
