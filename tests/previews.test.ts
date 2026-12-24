import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { metadata as customer } from "@/app/c/page";
import { metadata as create } from "@/app/new/page";
import { metadata as privacy } from "@/app/privacy/page";
import { metadata as rider } from "@/app/r/page";
import { metadata as seller } from "@/app/v/page";
import { CUSTOMER_PREVIEW, PASS_IMAGE, RIDER_PREVIEW, SELLER_PREVIEW, SITE_IMAGE } from "@/lib/previews";

describe("link previews", () => {
  it("each card link says what its reader is to do, in fixed words, and stays out of search", () => {
    const expected = [
      [customer, CUSTOMER_PREVIEW, "Confirm your delivery", "Say if you can receive it."],
      [rider, RIDER_PREVIEW, "Delivery for you to drop off", "See where to go."],
      [seller, SELLER_PREVIEW, "Your private seller link", "Keep it to yourself."],
    ] as const;
    for (const [page, preview, title, description] of expected) {
      expect(page.openGraph).toEqual(preview.openGraph);
      expect(page.openGraph).toMatchObject({ title, description, images: [PASS_IMAGE] });
      expect(page.robots).toEqual({ index: false, follow: false });
    }
  });

  it("public pages preview with their own title and the picture that says what DropNod is for", () => {
    expect(create.openGraph).toMatchObject({ title: "Create a delivery pass | DropNod", images: [SITE_IMAGE] });
    expect(privacy.openGraph).toMatchObject({ title: "Privacy | DropNod", images: [SITE_IMAGE] });
  });

  it.each([PASS_IMAGE, SITE_IMAGE])("$url is a 1200×630 PNG, small enough for WhatsApp to show", (image) => {
    const png = readFileSync(`public${image.url}`);
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([image.width, image.height]);
    expect(png.length).toBeLessThan(300 * 1024);
  });
});
