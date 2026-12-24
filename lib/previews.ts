import type { Metadata } from "next";

// What a shared link looks like (WhatsApp, X) before it is opened. A card link's preview is fetched without the part
// after #, so it can never know whose delivery it is: every text here is fixed and holds no personal details.

/** The one place the live address is written. A custom domain later is a change here. */
export const SITE_URL = "https://dropnod.pages.dev";

const picture = (url: string, alt: string) => ({ url, width: 1200, height: 630, alt });

/** Card links. The picture only names the thing; the title under it says what to do, so nothing is said twice. */
export const PASS_IMAGE = picture("/og.png", "A striped gate barrier and the words Delivery pass");
/** Public pages, seen by people who have no delivery coming: the name only, and the words go under it. */
export const SITE_IMAGE = picture("/og-site.png", "A striped gate barrier and the name DropNod");

export function preview(title: string, description: string, image = SITE_IMAGE): Pick<Metadata, "openGraph" | "twitter"> {
  return {
    openGraph: { type: "website", siteName: "DropNod", title, description, images: [image] },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  };
}

export const SITE_DESCRIPTION = "Make sure your customer is in before your rider leaves. For people who sell online and send orders by rider.";
export const HOME_PREVIEW_TITLE = "Make sure your customer is in before your rider leaves";
export const HOME_PREVIEW_LINE = "For people who sell online and send orders by rider.";

function cardPreview(title: string, description: string) {
  return { description, ...preview(title, description, PASS_IMAGE) };
}

/** One per role: each link is opened by a different person with a different job. */
export const CUSTOMER_PREVIEW = cardPreview("Confirm your delivery", "Say if you can receive it.");
export const RIDER_PREVIEW = cardPreview("Delivery for you to drop off", "See where to go.");
export const SELLER_PREVIEW = cardPreview("Your private seller link", "Keep it to yourself.");
