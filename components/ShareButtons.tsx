"use client";

import { BookmarkSimpleIcon } from "@/components/icons/BookmarkSimpleIcon";
import { MotorcycleIcon } from "@/components/icons/MotorcycleIcon";
import { WhatsappLogoIcon } from "@/components/icons/WhatsappLogoIcon";
import { useId } from "react";
import { CopyButton } from "@/components/CopyButton";
import { Fold } from "@/components/Fold";
import { LinkButton } from "@/components/LinkButton";
import { customerMessage, firstName, riderMessage, whatsappUrl, yourLinkMessage } from "@/lib/client/share";
import type { VendorCard } from "@/shared/card";
import { formatPhone } from "@/shared/phone";

export interface ShareLinks {
  /** Full addresses, ready to send. */
  customer: string;
  rider: string;
  vendor: string;
}

/** A phone number that never breaks across two lines. */
function PhoneText({ value }: { value: string }) {
  return <span className="whitespace-nowrap">{formatPhone(value)}</span>;
}

/**
 * The ways to send a pass: to the customer, to the rider, and (optionally) to yourself, then the links to
 * show or copy. Used when a pass has just been made and when the vendor sends it again. `now` is the moment
 * the messages greet from ("Good morning") and say "today" from.
 */
export function ShareButtons({
  card,
  links,
  now,
  showOwn = true,
}: {
  card: VendorCard;
  links: ShareLinks;
  now: number;
  /** "Save my link" sends the private link to the vendor's own WhatsApp. Pointless on the vendor's own page. */
  showOwn?: boolean;
}) {
  const createdAt = now;
  // On a new pass the customer's link is the next job. On the seller's pass it is, until the customer has answered.
  const leads = showOwn || card.status === "AWAITING_BUYER";
  // The seller's pass already writes both numbers out, so it does not repeat them under the buttons.
  const caption = (phone: string | null | undefined) => showOwn || !phone;
  const id = useId();
  const rows: { key: keyof ShareLinks; label: string }[] = [
    { key: "customer", label: "Customer’s link" },
    { key: "rider", label: "Rider’s link" },
    { key: "vendor", label: "Your private link. Keep it safe." },
  ];

  return (
    <div className="space-y-6">
      <section className="space-y-2">
        <LinkButton
          variant={leads ? "primary" : "secondary"}
          href={whatsappUrl(card.buyerPhone, customerMessage(card, links.customer, createdAt))}
          icon={<WhatsappLogoIcon aria-hidden="true" weight="fill" size={26} />}
        >
          Send to customer
        </LinkButton>
        {caption(card.buyerPhone) && (
          <p className="text-ink-soft">
            {card.buyerPhone ? (
              <>Opens WhatsApp with {firstName(card.buyerName)}’s number <PhoneText value={card.buyerPhone} />.</>
            ) : (
              "Choose the customer in WhatsApp."
            )}
          </p>
        )}
      </section>

      <section className="space-y-2">
        <LinkButton
          variant="secondary"
          href={whatsappUrl(card.rider?.phone ?? null, riderMessage(card, links.rider, createdAt))}
          icon={<MotorcycleIcon aria-hidden="true" weight="bold" size={26} />}
        >
          Send to rider
        </LinkButton>
        {caption(card.rider?.phone) && (
          <p className="text-ink-soft">
            {card.rider ? (
              <>Opens WhatsApp with {firstName(card.rider.name)}’s number <PhoneText value={card.rider.phone} />.</>
            ) : (
              "Choose the rider in WhatsApp. You can send this later too."
            )}
          </p>
        )}
      </section>

      {showOwn && (
        <section className="space-y-2">
          <LinkButton
            variant="secondary"
            href={whatsappUrl(card.vendorPhone, yourLinkMessage(card, links.vendor, createdAt))}
            icon={<BookmarkSimpleIcon aria-hidden="true" weight="bold" size={26} />}
          >
            Save my link
          </LinkButton>
          <p className="text-ink-soft">Sends your private link to your own WhatsApp (<PhoneText value={card.vendorPhone} />). You need it to open this pass on another phone or browser.</p>
        </section>
      )}

      <Fold summary="Show or copy the links">
        {rows.map(({ key, label }) => (
          <div key={key}>
            <label htmlFor={`${id}-${key}`} className="block font-bold">
              {label}
            </label>
            <div className="mt-1 flex flex-wrap gap-2">
              <input
                id={`${id}-${key}`}
                readOnly
                value={links[key]}
                onFocus={(e) => e.currentTarget.select()}
                className="h-14 min-w-0 flex-[1_1_8rem] rounded-control border-2 border-ink bg-paper px-4 text-base"
              />
              <CopyButton text={links[key]} inputId={`${id}-${key}`} label={label} />
            </div>
          </div>
        ))}
      </Fold>
    </div>
  );
}
