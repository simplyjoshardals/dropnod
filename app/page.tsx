import { SecurityCameraIcon } from "@/components/icons/SecurityCameraIcon";
import { TicketIcon } from "@/components/icons/TicketIcon";
import type { Metadata } from "next";
import Link from "next/link";
import { buttonClasses } from "@/components/Button";
import { PassPreview } from "@/components/PassPreview";
import { SITE_DESCRIPTION, SITE_URL } from "@/lib/previews";
import { GUIDES } from "@/lib/guides";

export const metadata: Metadata = {
  title: "DropNod | Free delivery pass for online sellers",
  alternates: { canonical: "/" },
};

// Tells search engines what this is. Only true, fixed facts: no ratings or counts.
// WebSite gives the name shown above a search result; without it Google showed the host's ("Cloudflare").
const STRUCTURED_DATA = [
  {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: "DropNod",
    alternateName: new URL(SITE_URL).host,
    url: `${SITE_URL}/`,
  },
  {
    "@context": "https://schema.org",
    "@type": "WebApplication",
    name: "DropNod",
    url: `${SITE_URL}/`,
    description: SITE_DESCRIPTION,
    applicationCategory: "BusinessApplication",
    operatingSystem: "Any",
    offers: { "@type": "Offer", price: "0", priceCurrency: "NGN" },
  },
];

const STEPS = [
  [
    "You",
    "Fill in one short form. Send your customer and rider their links on WhatsApp.",
  ],
  [
    "Customer",
    // Kept together, so a line never ends on "4-".
    <>
      Taps Yes, says where the rider should stop, gets a{" "}
      <span className="whitespace-nowrap">4-digit PIN</span>.
    </>,
  ],
  [
    "Rider",
    "Sees where to go. Enters the customer’s PIN when handing over the parcel.",
  ],
] as const;

export default function Home() {
  return (
    <main className="mx-auto w-full max-w-[440px] px-[20px] pb-12 md:max-w-[920px]">
      {/* A data block, never run. `<` is escaped so no text in it can close the tag. */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(STRUCTURED_DATA).replace(/</g, "\\u003c"),
        }}
      />
      <header className="mb-4 flex flex-wrap items-center justify-between gap-x-3 md:mb-0">
        <p className="flex min-h-14 items-center gap-2 font-bold">
          <SecurityCameraIcon aria-hidden="true" weight="bold" size={26} />
          DropNod
        </p>
        <Link
          href="/v/"
          className="flex min-h-14 items-center font-bold underline underline-offset-4"
        >
          Your deliveries
        </Link>
      </header>

      {/* One column on a phone, in reading order. From 768px the words sit beside the pass, and the three steps run below both. */}
      <div className="grid grid-cols-1 gap-y-8 md:gap-y-5 md:grid-cols-2 md:items-start md:gap-x-12 md:pt-6">
        <div>
          <h1 className="text-balance font-display text-pin uppercase leading-[1.05] md:leading-[0.95] [@media(max-height:699px)]:text-window">
            Make sure your customer is in before your rider leaves
          </h1>
          <p className="mt-4 text-pretty leading-relaxed md:mt-3 md:text-lead md:leading-normal">
            For people who sell online and send orders by rider. DropNod isn’t a
            courier: you use your own rider.
          </p>
        </div>

        <div className="flex flex-col gap-3">
          <PassPreview />
          <Link href="/new" className={buttonClasses("primary", "text-center")}>
            <TicketIcon aria-hidden="true" weight="bold" size={24} />
            Make a delivery pass
          </Link>
          <p className="text-center text-ink-soft">
            Free. No sign-up. No app to install.
          </p>
        </div>

        <section aria-labelledby="how" className="pt-4 md:col-span-2 md:pt-3">
          <h2
            id="how"
            className="mb-4 font-display text-lead uppercase tracking-wider md:mb-2"
          >
            How it works
          </h2>
          <ol className="md:grid md:grid-cols-3 md:gap-x-6">
            {STEPS.map(([who, what]) => (
              <li
                key={who}
                className="text-pretty border-t-2 border-dashed border-ink py-5 md:py-3"
              >
                <strong className="mb-1 block md:mb-0">{who}</strong>
                {what}
              </li>
            ))}
          </ol>
        </section>
      </div>

      <footer className="border-t-2 border-dashed border-ink pt-3">
        <ul>
          {GUIDES.map((guide) => (
            <li key={guide.path}>
              <Link
                href={guide.path}
                className="inline-flex min-h-12 items-center font-bold underline underline-offset-4"
              >
                {guide.link}
              </Link>
            </li>
          ))}
        </ul>
        <Link
          href="/privacy"
          className="inline-flex min-h-14 items-center font-bold underline underline-offset-4"
        >
          Privacy
        </Link>
      </footer>
    </main>
  );
}
