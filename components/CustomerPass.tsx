import { LockKeyIcon, PhoneIcon, SealCheckIcon } from "@phosphor-icons/react/dist/ssr";
import { Barrier } from "@/components/Barrier";
import { buttonClasses } from "@/components/Button";
import { CodeBlock } from "@/components/CodeBlock";
import { Notice } from "@/components/Notice";
import { PassBlock } from "@/components/PassBlock";
import { firstName } from "@/lib/client/share";
import type { CustomerCard } from "@/shared/card";
import { formatDate, formatDay, formatWindow } from "@/shared/lagos";
import { formatPhone } from "@/shared/phone";

const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** A phone number as a Call button, with the number also written out (`tel:` fails in some in-app browsers). */
function CallBlock({ label, name, phone }: { label: string; name: string; phone: string }) {
  return (
    <PassBlock title={label}>
      <p className="text-lead font-bold">{name}</p>
      <a href={`tel:+${phone}`} className={buttonClasses("secondary", "text-center")}>
        <PhoneIcon aria-hidden="true" weight="bold" size={26} />
        <span>
          Call <span className="whitespace-nowrap">{formatPhone(phone)}</span>
        </span>
      </a>
    </PassBlock>
  );
}

/** What the customer sees once their link has loaded. Confirming comes in T2.3. */
export function CustomerPass({ card }: { card: CustomerCard }) {
  const day = formatDay(card.windowStart, card.serverNow);
  // "today", "tomorrow", or "on Tue 15 Dec": reads right after a verb in every case.
  const dayPhrase = day === "today" || day === "tomorrow" ? day : `on ${day}`;
  const when = `${formatWindow(card.windowStart)}`;
  const confirmed = card.status === "CONFIRMED" || card.status === "RESCHEDULE_REQUESTED";
  const finished = card.status === "DELIVERED" || card.status === "CANCELLED";
  const passed = !finished && card.serverNow >= card.windowEnd;

  const heading = {
    AWAITING_BUYER: `Can you receive your ${card.item} ${dayPhrase}?`,
    CONFIRMED: "You are confirmed",
    RESCHEDULE_REQUESTED: "New time requested",
    DELIVERED: "Delivered",
    CANCELLED: "Cancelled",
  }[card.status];
  const sub = {
    AWAITING_BUYER: `From ${card.vendorName}.`,
    CONFIRMED: `${card.vendorName} will send your ${card.item} ${dayPhrase}.`,
    RESCHEDULE_REQUESTED: `Waiting for ${card.vendorName} to answer.`,
    DELIVERED: `Your ${card.item} from ${card.vendorName} was delivered.`,
    CANCELLED: `${card.vendorName} cancelled this delivery.`,
  }[card.status];

  return (
    <article className="overflow-hidden rounded-pass border-2 border-ink bg-ground">
      <header className="px-[20px] pb-2 pt-5">
        <p className="flex items-center justify-between gap-3 text-ink-soft">
          <span>Delivery pass</span>
          <span className="font-bold tracking-widest">{card.passNo.toUpperCase()}</span>
        </p>
        <h1 className="mt-3 break-words font-display text-[2.25rem] uppercase leading-[0.95]">{heading}</h1>
        <p className="mt-3 break-words text-lead">{sub}</p>
      </header>

      <div className="px-[20px]">
        <Barrier state={card.status === "CONFIRMED" || card.status === "DELIVERED" ? "up" : "down"} className="mb-4 mt-2" />
      </div>

      {passed && (
        <div className="px-[20px] pb-4">
          <Notice>That time has passed. Ask {card.vendorName} for a new time.</Notice>
        </div>
      )}

      {card.status === "RESCHEDULE_REQUESTED" && card.reschedule ? (
        <PassBlock title={card.reschedule.windowStart != null ? "Time you asked for" : "What you asked"}>
          {card.reschedule.windowStart != null && (
            <>
              <p className="font-display text-window uppercase leading-none">
                {sentence(formatDay(card.reschedule.windowStart, card.serverNow))}
              </p>
              <p className="text-lead">{formatWindow(card.reschedule.windowStart)}</p>
            </>
          )}
          {card.reschedule.note && <p className="break-words">{card.reschedule.note}</p>}
        </PassBlock>
      ) : null}

      <PassBlock title={card.status === "RESCHEDULE_REQUESTED" ? "Time it was set for" : "When"}>
        <p className="font-display text-window uppercase leading-none">{sentence(day)}</p>
        <p className="text-lead">
          {when}
          {day === "today" || day === "tomorrow" ? <span className="text-ink-soft"> · {formatDate(card.windowStart)}</span> : null}
        </p>
      </PassBlock>

      <CallBlock label="From" name={card.vendorName} phone={card.vendorPhone} />

      {card.rider && <CallBlock label="Your rider" name={firstName(card.rider.name)} phone={card.rider.phone} />}

      {confirmed && (
        <PassBlock title="Your delivery PIN">
          <p className="flex items-start gap-2">
            <LockKeyIcon aria-hidden="true" weight="bold" size={26} className="shrink-0" />
            Give this to the rider only when you receive your parcel.
          </p>
          <CodeBlock id="pin" label="Delivery PIN" value={card.deliveryPin} />
        </PassBlock>
      )}

      {card.status === "DELIVERED" && (
        <PassBlock>
          <p className="flex items-center gap-3 text-lead font-bold">
            <SealCheckIcon aria-hidden="true" weight="fill" size={32} />
            Nothing more to do.
          </p>
        </PassBlock>
      )}
    </article>
  );
}

/**
 * The same shape as the loaded pass, so little moves when the real one arrives.
 * Sizes are in rem (measured on a real awaiting pass: heading of three lines (209px), then
 * "When", "From" and "Your rider"), so they follow the person's text size too.
 */
export function PassSkeleton({ slow }: { slow: boolean }) {
  const bar = "rounded-control bg-ink/10";
  const block = "overflow-hidden border-t-2 border-dashed border-ink px-[20px] py-5";
  return (
    <div aria-busy="true">
      <article className="overflow-hidden rounded-pass border-2 border-ink bg-ground">
        <header className="h-[13.0625rem] overflow-hidden px-[20px] pb-2 pt-5">
          <div className={`${bar} h-6 w-1/2`} />
          <div className={`${bar} mt-3 h-[6.4rem]`} />
          <div className={`${bar} mt-3 h-[1.875rem] w-2/3`} />
        </header>
        <div className="px-[20px]">
          <Barrier state="down" className="mb-4 mt-2 opacity-40" />
        </div>
        <div className={`${block} h-[10.25rem]`}>
          <div className={`${bar} h-7 w-1/4`} />
          <div className={`${bar} mt-4 h-10 w-2/3`} />
          <div className={`${bar} mt-4 h-8 w-1/2`} />
        </div>
        <div className={`${block} h-[11.875rem]`}>
          <div className={`${bar} h-7 w-1/4`} />
          <div className={`${bar} mt-4 h-8 w-1/2`} />
          <div className={`${bar} mt-4 h-14`} />
        </div>
        <div className={`${block} h-[11.875rem]`}>
          <div className={`${bar} h-7 w-1/4`} />
          <div className={`${bar} mt-4 h-8 w-1/2`} />
          <div className={`${bar} mt-4 h-14`} />
        </div>
      </article>
      <p role="status" className="mt-4 min-h-6 text-ink-soft">
        {slow ? "Still loading. Your connection may be slow." : ""}
      </p>
    </div>
  );
}
