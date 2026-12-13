"use client";

import { BookmarkSimpleIcon, CheckCircleIcon, MotorcycleIcon, WhatsappLogoIcon } from "@phosphor-icons/react/dist/ssr";
import { useId } from "react";
import { Button } from "@/components/Button";
import { CopyButton } from "@/components/CopyButton";
import { Fold } from "@/components/Fold";
import { LinkButton } from "@/components/LinkButton";
import { Notice } from "@/components/Notice";
import { customerMessage, firstName, riderMessage, whatsappUrl, yourLinkMessage } from "@/lib/client/share";
import type { VendorCard } from "@/shared/card";
import { formatPhone } from "@/shared/phone";

export interface Created {
  card: VendorCard;
  /** Full addresses, ready to send. */
  links: { customer: string; rider: string; vendor: string };
  storageOk: boolean;
  /** When the pass was made, so the greeting and "today" in the messages are fixed and testable. */
  createdAt: number;
}

/** A phone number that never breaks across two lines. */
function PhoneText({ value }: { value: string }) {
  return <span className="whitespace-nowrap">{formatPhone(value)}</span>;
}

/** What the vendor sees once the pass exists: three ways to send a link, and the links themselves. */
export function SharePanel({ created, onAnother }: { created: Created; onAnother: () => void }) {
  const { card, links, createdAt } = created;
  const id = useId();
  const rows: { key: keyof Created["links"]; label: string }[] = [
    { key: "customer", label: "Customer’s link" },
    { key: "rider", label: "Rider’s link" },
    { key: "vendor", label: "Your private link. Keep it safe." },
  ];

  return (
    <div className="mt-2 space-y-6">
      <div className="flex items-center gap-3 rounded-pass bg-go p-4 font-bold text-on-go">
        <CheckCircleIcon aria-hidden="true" weight="fill" size={32} className="shrink-0" />
        Your pass for {firstName(card.buyerName)} is ready.
      </div>

      {!created.storageOk && (
        <Notice>This browser does not let us save on this device. Send your private link to yourself now. It is the only way back to this pass.</Notice>
      )}

      <section className="space-y-2">
        <LinkButton
          href={whatsappUrl(card.buyerPhone, customerMessage(card, links.customer, createdAt))}
          icon={<WhatsappLogoIcon aria-hidden="true" weight="fill" size={26} />}
        >
          Send to customer
        </LinkButton>
        <p className="text-ink-soft">
          {card.buyerPhone ? (
            <>Opens WhatsApp with {firstName(card.buyerName)}’s number <PhoneText value={card.buyerPhone} />.</>
          ) : (
            "Choose the customer in WhatsApp."
          )}
        </p>
      </section>

      <section className="space-y-2">
        <LinkButton
          variant="secondary"
          href={whatsappUrl(card.rider?.phone ?? null, riderMessage(card, links.rider, createdAt))}
          icon={<MotorcycleIcon aria-hidden="true" weight="bold" size={26} />}
        >
          Send to rider
        </LinkButton>
        <p className="text-ink-soft">
          {card.rider ? (
            <>Opens WhatsApp with {firstName(card.rider.name)}’s number <PhoneText value={card.rider.phone} />.</>
          ) : (
            "Choose the rider in WhatsApp. You can send this later too."
          )}
        </p>
      </section>

      <section className="space-y-2">
        <LinkButton
          variant="secondary"
          href={whatsappUrl(card.vendorPhone, yourLinkMessage(card, links.vendor, createdAt))}
          icon={<BookmarkSimpleIcon aria-hidden="true" weight="bold" size={26} />}
        >
          Save my link
        </LinkButton>
        <p className="text-ink-soft">Sends your private link to your own WhatsApp (<PhoneText value={card.vendorPhone} />). It is the only way back to this pass.</p>
      </section>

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

      <Button variant="secondary" onClick={onAnother}>
        Create another pass
      </Button>
    </div>
  );
}
