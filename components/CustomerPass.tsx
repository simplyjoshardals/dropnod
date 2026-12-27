"use client";

import { ArrowDownIcon } from "@/components/icons/ArrowDownIcon";
import { ClockClockwiseIcon } from "@/components/icons/ClockClockwiseIcon";
import { HouseLineIcon } from "@/components/icons/HouseLineIcon";
import { WhatsappLogoIcon } from "@/components/icons/WhatsappLogoIcon";
import { useEffect, useRef, useState } from "react";
import { Barrier } from "@/components/Barrier";
import { Button } from "@/components/Button";
import { CodeBlock } from "@/components/CodeBlock";
import { ContactBlock } from "@/components/ContactBlock";
import { DIRECTIONS_ID, DirectionsBlock, hasDirections } from "@/components/DirectionsBlock";
import { LinkButton } from "@/components/LinkButton";
import { Notice } from "@/components/Notice";
import { PassBlock } from "@/components/PassBlock";
import { RescheduleBlock } from "@/components/RescheduleBlock";
import { CONFIRM_MESSAGES, type ConfirmOutcome } from "@/lib/client/confirm";
import type { Directions, SaveOutcome } from "@/lib/client/details";
import type { RescheduleDetails, RescheduleOutcome } from "@/lib/client/reschedule";
import { firstName, vendorLateMessage, vendorReplyMessage, whatsappUrl } from "@/lib/client/share";
import type { CustomerCard } from "@/shared/card";
import { restingBarrier } from "@/shared/barrier";
import { formatDate, formatDay, formatWindow } from "@/shared/lagos";

const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * What the customer sees once their link has loaded, the one-tap "Yes", and "I need a new time".
 * `confirm`, `saveDetails` and `requestTime` make the calls and say what happened; `onCard` puts a newer card on
 * screen; `onReload` loads the real state again when a yes or a request is no longer possible.
 */
export function CustomerPass({
  card,
  confirm,
  saveDetails,
  requestTime,
  onCard,
  onReload,
}: {
  card: CustomerCard;
  confirm: (version: number) => Promise<ConfirmOutcome>;
  saveDetails: (version: number, directions: Directions) => Promise<SaveOutcome>;
  requestTime: (version: number, details: RescheduleDetails) => Promise<RescheduleOutcome>;
  onCard: (card: CustomerCard) => void;
  onReload: () => void;
}) {
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  // True once a yes from this screen has been saved. It only feeds the screen-reader announcement: the
  // barrier lifts by itself when the status changes (the Barrier animates, or not, with reduced motion).
  const [justConfirmed, setJustConfirmed] = useState(false);
  // The "I need a new time" form, and whether a request from this screen has just been saved. The second one
  // moves focus to the new heading and feeds the screen-reader announcement.
  const [formOpen, setFormOpen] = useState(false);
  const [justAsked, setJustAsked] = useState(false);
  const [backedOut, setBackedOut] = useState(false); // so focus returns to “I need a new time”
  const openForm = () => {
    setBackedOut(false);
    setFormOpen(true);
  };
  const heading1 = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (justAsked) heading1.current?.focus();
  }, [justAsked]);

  async function tapYes() {
    if (sending) return;
    setSending(true);
    setMessage(null);
    const outcome = await confirm(card.version);
    setSending(false);
    if (outcome.kind === "done") {
      setJustConfirmed(true);
      onCard(outcome.card);
    } else if (outcome.kind === "changed") {
      setMessage(CONFIRM_MESSAGES.changed);
      onCard(outcome.card);
    } else if (outcome.kind === "failed") {
      setMessage(outcome.message);
    } else {
      onReload();
    }
  }

  const day = formatDay(card.windowStart, card.serverNow);
  const timeSlot = formatWindow(card.windowStart);
  const today = day === "today" || day === "tomorrow";
  const finished = card.status === "DELIVERED" || card.status === "CANCELLED";
  const passed = !finished && card.serverNow >= card.windowEnd;
  const asking = card.status === "AWAITING_BUYER" && !passed;
  const confirmed = card.status === "CONFIRMED";
  // A request can be made while the pass is awaiting or confirmed, and only before its time has passed (after that
  // the page already says to ask the vendor). The server allows more, but a screen would only mislead.
  const canAsk = (asking || confirmed) && !passed;
  const showForm = canAsk && formOpen;
  // A pass still waiting or confirmed after its time says so in the heading, instead of asking or promising.
  const overdue = passed && (confirmed || card.status === "AWAITING_BUYER");

  const heading = overdue
    ? "That time has passed"
    : {
        AWAITING_BUYER: `Can you receive your ${card.item}?`,
        CONFIRMED: "Delivery confirmed",
        RESCHEDULE_REQUESTED: "New time requested",
        DELIVERED: "Delivered",
        CANCELLED: "Cancelled",
      }[card.status];
  // The day and time sit large in the header while they matter: when asked, and once confirmed.
  const showWhen = !passed && (asking || confirmed);
  const sub = overdue
    ? `Your parcel was set for ${day}, ${timeSlot}.`
    : {
        AWAITING_BUYER: `${today ? `${formatDate(card.windowStart)} · ` : ""}From ${card.vendorName}`,
        CONFIRMED: `Your ${card.item}${today ? ` · ${formatDate(card.windowStart)}` : ""}`,
        RESCHEDULE_REQUESTED: `Waiting for ${card.vendorName} to answer.`,
        DELIVERED: "Your parcel has arrived.",
        CANCELLED: `${card.vendorName} cancelled this delivery.`,
      }[card.status];

  // A button, not a "#directions" link: the address after # holds the pass token.
  function goToDirections() {
    const block = document.getElementById(DIRECTIONS_ID);
    block?.focus({ preventScroll: true });
    const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    block?.scrollIntoView({ behavior: still ? "auto" : "smooth" });
  }

  const vendor = (
    <ContactBlock
      name={card.vendorName}
      phone={card.vendorPhone}
      // The "I said yes" message has its own button under the PIN.
      message={overdue ? vendorLateMessage(card, card.serverNow) : undefined}
    />
  );
  const rider = card.rider && !finished && (
    <ContactBlock name={firstName(card.rider.name)} role="your rider" phone={card.rider.phone} />
  );

  return (
    <article className="overflow-hidden rounded-pass border-2 border-ink bg-ground">
      <header className="px-[20px] pb-2 pt-5">
        <p className="flex items-center justify-between gap-3 text-ink-soft">
          <span>Delivery pass</span>
          <span className="font-bold tracking-widest">No. {card.passNo.toUpperCase()}</span>
        </p>
        <h1 ref={heading1} tabIndex={-1} className="mt-3 break-words font-display text-[length:min(2.25rem,15vw)] uppercase leading-[0.95]">{heading}</h1>
        {/* Each half stays whole, so a long date breaks between the day and the time. */}
        {showWhen && (
          <p className="mt-3 font-display text-[length:min(1.875rem,13vw)] uppercase leading-none">
            <span className="whitespace-nowrap">{sentence(day)},</span> <span className="whitespace-nowrap">{timeSlot}</span>
          </p>
        )}
        <p className={`${showWhen ? "mt-2 text-ink-soft" : "mt-3 text-lead"} break-words`}>{sub}</p>
        {/* Smaller than a full button, so the PIN below stays close to the top of a small screen. */}
        {confirmed && !passed && !hasDirections(card) && (
          <button type="button" onClick={goToDirections} className="mt-2 flex min-h-12 items-center gap-2 rounded-control border-2 border-ink px-[12px] py-0.5 text-left font-bold leading-tight">
            <ArrowDownIcon aria-hidden="true" weight="bold" size={22} className="shrink-0" />
            Next: tell the rider where to stop
          </button>
        )}
      </header>

      <div className="px-[20px]">
        <Barrier state={restingBarrier(card.status)} className="mb-4 mt-2" />
      </div>
      <p role="status" className="sr-only">
        {justConfirmed
          ? "Confirmed. Your delivery PIN is shown below."
          : justAsked
            ? `Request sent. ${card.vendorName} will answer.`
            : ""}
      </p>

      {overdue && !confirmed && (
        <div className="px-[20px] pb-4">
          <Notice>Ask {card.vendorName} for a new time.</Notice>
        </div>
      )}

      {asking && !showForm && (
        <PassBlock>
          {message && <Notice>{message}</Notice>}
          <p className="text-pretty">Tap Yes to get your delivery PIN.</p>
          <Button icon={<HouseLineIcon aria-hidden="true" weight="bold" size={26} />} onClick={tapYes} disabled={sending} aria-busy={sending}>
            {sending ? "Confirming…" : "Yes, I can receive it"}
          </Button>
          <Button variant="secondary" icon={<ClockClockwiseIcon aria-hidden="true" weight="bold" size={26} />} onClick={openForm} autoFocus={backedOut} onBlur={() => setBackedOut(false)} disabled={sending}>
            I need a new time
          </Button>
        </PassBlock>
      )}

      {/* The PIN takes the place of the Yes button: it is what the customer needs when the rider arrives. */}
      {confirmed && (
        <PassBlock title="Your delivery PIN">
          <CodeBlock id="pin" label="Delivery PIN" value={card.deliveryPin} copy={false} />
          <p>Give this to the rider only when you receive your parcel.</p>
          <p className="text-ink-soft">Open this link again to see your PIN.</p>
          {/* The seller is not told by DropNod, so the customer can. Not once the time is over: the seller's block asks then. */}
          {!passed && (
            <LinkButton
              variant="secondary"
              href={whatsappUrl(card.vendorPhone, vendorReplyMessage(card, card.serverNow))}
              icon={<WhatsappLogoIcon aria-hidden="true" weight="bold" size={26} className="shrink-0" />}
            >
              Tell {card.vendorName} you said yes
            </LinkButton>
          )}
          {/* Under the PIN, not over it: a late rider still needs the PIN first. */}
          {passed && <Notice>If your rider is still coming, keep your PIN ready. If not, ask {card.vendorName} for a new time.</Notice>}
        </PassBlock>
      )}

      {/* The server refuses a save once the time is over, so the form goes then too. */}
      {confirmed && !passed && (
        <DirectionsBlock card={card} save={(d) => saveDetails(card.version, d)} onCard={onCard} onReload={onReload} />
      )}

      {/* Under the directions, not over them: a confirmed customer's next job is the PIN and the rider's stop. */}
      {confirmed && canAsk && !showForm && (
        <PassBlock>
          <Button variant="secondary" icon={<ClockClockwiseIcon aria-hidden="true" weight="bold" size={26} />} onClick={openForm} autoFocus={backedOut} onBlur={() => setBackedOut(false)}>
            I need a new time
          </Button>
        </PassBlock>
      )}

      {showForm && (
        <RescheduleBlock
          card={card}
          request={requestTime}
          onCard={onCard}
          onAsked={() => {
            setFormOpen(false);
            setJustAsked(true);
          }}
          onReload={onReload}
          onClose={() => {
            setBackedOut(true);
            setFormOpen(false);
          }}
        />
      )}

      {card.status === "RESCHEDULE_REQUESTED" && (
        <PassBlock title={card.reschedule?.windowStart != null ? "Time you asked for" : "What you asked"}>
          {card.reschedule?.windowStart != null && (
            <>
              <p className="font-display text-window uppercase leading-none">
                {sentence(formatDay(card.reschedule.windowStart, card.serverNow))}
              </p>
              <p className="text-lead">{formatWindow(card.reschedule.windowStart)}</p>
            </>
          )}
          {card.reschedule?.note && <p className="break-words">{card.reschedule.note}</p>}
          <p className="text-ink-soft">
            It was set for {day}, {timeSlot}.
          </p>
        </PassBlock>
      )}

      {confirmed ? (
        <>
          {rider}
          {vendor}
        </>
      ) : (
        <>
          {vendor}
          {rider}
        </>
      )}
    </article>
  );
}

/**
 * The same shape as the loaded pass, so little moves when the real one arrives.
 * Sizes are in rem (worked out for an awaiting pass with a three-line heading and a rider: header,
 * Yes button, vendor, rider), so they follow the person's text size too.
 */
export function PassSkeleton({ slow }: { slow: boolean }) {
  const bar = "rounded-control bg-ink/10";
  const block = "overflow-hidden border-t-2 border-dashed border-ink px-[20px] py-5";
  return (
    <div aria-busy="true">
      <article className="overflow-hidden rounded-pass border-2 border-ink bg-ground">
        <header className="h-[15rem] overflow-hidden px-[20px] pb-2 pt-5">
          <div className={`${bar} h-6 w-1/2`} />
          <div className={`${bar} mt-3 h-[6.4rem]`} />
          <div className={`${bar} mt-3 h-[1.875rem]`} />
          <div className={`${bar} mt-2 h-6 w-2/3`} />
        </header>
        <div className="px-[20px]">
          <Barrier state="down" className="mb-4 mt-2 opacity-40" />
        </div>
        <div className={`${block} h-[6.125rem]`}>
          <div className={`${bar} h-14`} />
        </div>
        <div className={`${block} h-[11.875rem]`}>
          <div className={`${bar} h-7 w-1/2`} />
          <div className={`${bar} mt-4 h-[1.875rem] w-2/3`} />
          <div className={`${bar} mt-4 h-14`} />
        </div>
        <div className={`${block} h-[11.875rem]`}>
          <div className={`${bar} h-7 w-1/2`} />
          <div className={`${bar} mt-4 h-[1.875rem] w-2/3`} />
          <div className={`${bar} mt-4 h-14`} />
        </div>
      </article>
      <p role="status" className="mt-4 min-h-6 text-ink-soft">
        {slow ? "Still loading. Your connection may be slow." : ""}
      </p>
    </div>
  );
}
