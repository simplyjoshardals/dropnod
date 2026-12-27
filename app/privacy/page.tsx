import { SecurityCameraIcon } from "@/components/icons/SecurityCameraIcon";
import type { Metadata } from "next";
import { preview } from "@/lib/previews";
import Link from "next/link";
import type { ReactNode } from "react";
import { KEEP_AFTER_WINDOW, MAX_LIFETIME } from "@/shared/windows";

const DESCRIPTION = "What DropNod keeps, who can see it, and when it is deleted.";

export const metadata: Metadata = {
  title: "Privacy | DropNod",
  description: DESCRIPTION,
  alternates: { canonical: "/privacy/" },
  ...preview("Privacy | DropNod", DESCRIPTION),
};

// From the rules the server follows, so this page cannot drift from them.
const DAYS_AFTER = KEEP_AFTER_WINDOW / 86400;
const DAYS_AT_MOST = MAX_LIFETIME / 86400;

const EMAIL = "practicepips@gmail.com";
const link = "font-bold underline underline-offset-4";

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-t-2 border-dashed border-ink py-5">
      <h2 className="mb-3 font-display text-lead uppercase tracking-wider">{title}</h2>
      <div className="flex flex-col gap-3 text-pretty">{children}</div>
    </section>
  );
}

const list = "flex list-disc flex-col gap-2 pl-5";

/** Plain text, drawn at build time, so it reads without JavaScript. Change it when what is kept changes. */
export default function Privacy() {
  return (
    <main className="mx-auto w-full max-w-[640px] px-[20px] pb-12">
      <header>
        <Link href="/" className="inline-flex min-h-14 items-center gap-2 font-bold">
          <SecurityCameraIcon aria-hidden="true" weight="bold" size={26} />
          DropNod
        </Link>
      </header>

      <h1 className="font-display text-pin uppercase leading-[0.95]">Privacy</h1>
      <p className="mt-3 mb-5 text-pretty">
        DropNod makes a delivery pass so a seller, a customer and a rider know the same thing. It is run from Lagos,
        Nigeria. Last updated <span className="whitespace-nowrap">25 December 2026</span>.
      </p>

      <Part title="What is on a pass">
        <ul className={list}>
          <li>From the seller: business name and WhatsApp number, the customer’s name, the item and the delivery time.</li>
          <li>If added: the customer’s number, and the rider’s name and number.</li>
          <li>From the customer, if they choose: a landmark, a gate code, a note, their phone’s location, or a request for a new time.</li>
          <li>From using the pass: when the customer first opened it, and when and how it was delivered or cancelled.</li>
        </ul>
        <p>We use these only to run that delivery.</p>
      </Part>

      <Part title="Who can see it">
        <p>Each person gets their own private link. Anyone holding a link sees what it shows, so do not forward it.</p>
        <ul className={list}>
          <li>The seller sees the pass, except the customer’s PIN.</li>
          <li>The customer sees the pass, the seller’s number, the rider’s name and number, and the PIN.</li>
          <li>The rider sees the customer’s name and number, the seller’s name and number, and where to stop. Never the PIN.</li>
        </ul>
        <p>DropNod’s operator can see what is in the database, to run the service and fix problems.</p>
        <p>If a seller typed your details and you did not expect it, ask them to delete the pass, or email us.</p>
      </Part>

      <Part title="When it is deleted">
        <ul className={list}>
          <li>
            A pass stops working {DAYS_AFTER} days after its delivery time ends, and never lasts more than {DAYS_AT_MOST} days.
            It is then removed within about an hour.
          </li>
          <li>The seller can delete a pass at any time with “Delete pass”.</li>
          <li>Our database keeps a history, so deleted details can still be recovered for up to 7 more days.</li>
        </ul>
      </Part>

      <Part title="Messages from DropNod">
        <p>
          Only if a seller ticks the box, we keep their WhatsApp number to message them about new features. It is kept
          apart from passes and stays after they are deleted, until the seller asks us to remove it.
        </p>
        <p>
          To stop: open the private link of any pass still working and tap “Stop contacting me”, or email us with the
          number.
        </p>
      </Part>

      <Part title="On your own phone">
        <p>
          Your browser remembers a seller’s business name and number, and the passes made on that phone (with their
          private links), to save typing. A name tried on the home page is kept until a pass is made or the tab is
          closed. Clearing your browser’s site data removes all of this.
        </p>
      </Part>

      <Part title="Other services">
        <ul className={list}>
          <li>Cloudflare hosts DropNod and its database, possibly outside Nigeria. Like any host, it sees your internet address.</li>
          <li>
            To stop abuse, that address is also used to limit how many passes can be made, and taps counted, in a
            minute. DropNod does not save it.
          </li>
          <li>When you send a message with WhatsApp, WhatsApp receives what is in it.</li>
          <li>When a rider or seller taps “Open map”, Google Maps receives the location.</li>
        </ul>
        <p>We count passes made, opened, answered and delivered each day, and taps on “Make your own delivery pass”. The counts hold no names or numbers.</p>
        <p>DropNod has no adverts and no tracking tools, and does not sell your details.</p>
      </Part>

      <Part title="Your rights">
        <p>
          Under the Nigeria Data Protection Act 2023 you can ask to see, correct or delete your details, object to how
          they are used, and withdraw consent you gave. The messages list rests on your consent. Pass details are used
          because the delivery pass cannot work without them.
        </p>
        <p>
          Email{" "}
          <a className={link} href={`mailto:${EMAIL}`}>
            {EMAIL}
          </a>
          .
        </p>
        <p>
          You can also complain to the{" "}
          <a className={link} href="https://ndpc.gov.ng">
            Nigeria Data Protection Commission
          </a>
          .
        </p>
      </Part>
    </main>
  );
}
