import { PhoneIcon } from "@/components/icons/PhoneIcon";
import { WhatsappLogoIcon } from "@/components/icons/WhatsappLogoIcon";
import type { ReactNode } from "react";
import { buttonClasses } from "@/components/Button";
import { LinkButton } from "@/components/LinkButton";
import { PassBlock } from "@/components/PassBlock";
import { whatsappUrl } from "@/lib/client/share";
import { formatPhone } from "@/shared/phone";

/**
 * One person to reach: who, their number written out once (`tel:` fails in some in-app browsers),
 * and Call. With `message` there is a WhatsApp button beside Call.
 */
export function ContactBlock({
  name,
  role,
  phone,
  message,
  note,
  children,
}: {
  name: string;
  role?: string;
  phone: string;
  message?: string;
  /** A line under the name, such as when the customer opened their link. */
  note?: string;
  /** Anything that belongs to this person and comes after Call, such as the vendor's “Change rider” button. */
  children?: ReactNode;
}) {
  const number = <p className="select-all whitespace-nowrap text-[length:min(1.25rem,8.5vw)] leading-normal">{formatPhone(phone)}</p>;
  const call = (
    <a href={`tel:+${phone}`} aria-label={`Call ${name}`} className={buttonClasses("secondary", "text-center")}>
      <PhoneIcon aria-hidden="true" weight="bold" size={26} className="shrink-0" />
      Call
    </a>
  );
  return (
    <PassBlock>
      <h2 className="break-words text-lead">
        <span className="font-bold">{name}</span>
        {role && <span className="text-ink-soft">, {role}</span>}
      </h2>
      {note && <p className="text-ink-soft">{note}</p>}
      {number}
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(9rem,100%),1fr))] gap-3">
        {call}
        {message && (
          <LinkButton
            variant="secondary"
            href={whatsappUrl(phone, message)}
            aria-label={`WhatsApp ${name}`}
            icon={<WhatsappLogoIcon aria-hidden="true" weight="bold" size={26} className="shrink-0" />}
          >
            WhatsApp
          </LinkButton>
        )}
      </div>
      {children}
    </PassBlock>
  );
}