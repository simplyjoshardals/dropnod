"use client";

import { NavigationArrowIcon } from "@/components/icons/NavigationArrowIcon";
import { Fragment, useEffect, useRef } from "react";
import { Barrier } from "@/components/Barrier";
import { CodeBlock } from "@/components/CodeBlock";
import { ContactBlock } from "@/components/ContactBlock";
import { LinkButton } from "@/components/LinkButton";
import { PassBlock } from "@/components/PassBlock";
import { PinEntry } from "@/components/PinEntry";
import { type Verdict, VerdictHeader } from "@/components/VerdictHeader";
import type { DeliverOutcome } from "@/lib/client/deliver";
import { directionsUrl } from "@/lib/client/maps";
import { firstName } from "@/lib/client/share";
import { restingBarrier } from "@/shared/barrier";
import type { RiderCard } from "@/shared/card";
import { formatDay, formatWindow } from "@/shared/lagos";

/** "Today, 2PM to 4PM" to start a line, "today, 2PM to 4PM" inside a sentence. */
const whenText = (card: RiderCard, startOfLine = true) => {
  const day = formatDay(card.windowStart, card.serverNow);
  return `${startOfLine ? `${day.charAt(0).toUpperCase()}${day.slice(1)}` : day}, ${formatWindow(card.windowStart)}`;
};

/** The one thing the rider needs first: go, call, or do not go. */
export function riderVerdict(card: RiderCard): Verdict {
  const buyer = firstName(card.buyerName);
  const when = whenText(card, false);
  // The customer's number is optional. The seller's is always there.
  const ask = `Call ${card.buyerPhone ? buyer : card.vendorName} before you leave.`;
  // Once the time is over the heading already says "Call first", and the Call buttons say whom.
  const late = `The time was ${when}.`;
  const passed = card.serverNow >= card.windowEnd;

  switch (card.status) {
    case "CANCELLED":
      return { word: "Do not go", tone: "stop", line: `${card.vendorName} cancelled this delivery.` };
    case "DELIVERED":
      return { word: "Delivered", tone: "go", line: "Delivery recorded." };
    case "RESCHEDULE_REQUESTED":
      return { word: "Do not go", tone: "stop", line: `${buyer} asked for a new time. Wait for ${card.vendorName}.` };
    case "AWAITING_BUYER":
      return passed
        ? { word: "Call first", tone: "wait", line: late }
        : { word: "No reply yet", tone: "wait", line: ask };
    case "CONFIRMED":
      return passed
        ? { word: "Call first", tone: "wait", line: late }
        : { word: "Go", tone: "go", line: `${buyer} is expecting you.` };
  }
}

/**
 * What the rider sees once their link has loaded. Anything the customer did not give is left out.
 * `deliver` sends the PIN and says what happened; `onCard` shows the delivered pass; `onChanged` asks for a
 * fresh look at the pass when saying yes or no is no longer possible.
 */
export function RiderPass({
  card,
  deliver,
  onCard,
  onChanged,
}: {
  card: RiderCard;
  deliver: (pin: string) => Promise<DeliverOutcome>;
  onCard: (card: RiderCard) => void;
  onChanged: () => void;
}) {
  const verdict = riderVerdict(card);
  const finished = card.status === "DELIVERED" || card.status === "CANCELLED";
  const passed = card.serverNow >= card.windowEnd;
  const buyer = firstName(card.buyerName);
  const map = directionsUrl(card.lat, card.lng);
  const nothing = !card.gateCode && !card.landmark && !card.instruction && !map;

  // Once delivered, move to the new heading so a screen reader says "Delivered".
  const heading = useRef<HTMLHeadingElement>(null);
  const was = useRef(card.status);
  useEffect(() => {
    if (card.status === "DELIVERED" && was.current !== "DELIVERED") heading.current?.focus();
    was.current = card.status;
  }, [card.status]);

  const contact = card.buyerPhone ? <ContactBlock name={buyer} role="your customer" phone={card.buyerPhone} /> : null;
  const seller = <ContactBlock name={card.vendorName} role="the seller" phone={card.vendorPhone} />;
  // Keyed, like the PIN box: they swap places if the time ends while the page is open, and typed digits must survive.
  const people = (
    <Fragment key="people">
      {contact}
      {seller}
    </Fragment>
  );
  // Only a confirmed pass can be closed with a PIN. Late is fine: riders run late.
  const pinEntry =
    card.status === "CONFIRMED" ? (
      <PinEntry
        key="pin"
        triesLeft={card.pinTriesLeft}
        vendorName={card.vendorName}
        buyerName={buyer}
        deliver={deliver}
        onDelivered={onCard}
        onChanged={onChanged}
      />
    ) : null;
  // When the verdict says to call first, the call comes before the PIN; otherwise the handover comes first.
  const callFirst = verdict.tone === "wait";

  return (
    <article className="overflow-hidden rounded-pass border-2 border-ink bg-ground">
      {/* The time lives here, so the gate code is on the first screen. A time that is over is in the line above. */}
      <VerdictHeader
        verdict={verdict}
        passNo={card.passNo}
        headingRef={heading}
        small={
          <>
          {!finished && !passed && `${whenText(card)} · `}
          {card.item} for {card.buyerName}, from {card.vendorName}
          </>
        }
      />

      <div className="px-[20px]">
        <Barrier state={restingBarrier(card.status)} className="mb-3 mt-3" />
      </div>

      {!finished && (
        <>
          {card.gateCode ? (
            <PassBlock title="Gate code">
              <CodeBlock id="gate-code" label="Gate code" value={card.gateCode} size="gate" />
              {card.landmark && <p className="break-words text-lead">{card.landmark}</p>}
            </PassBlock>
          ) : card.landmark ? (
            <PassBlock title="Where to stop">
              <p
                className={`break-words rounded-control border-[3px] border-ink bg-paper p-4 font-bold ${
                  card.landmark.length > 60 ? "text-lead" : "text-window leading-tight"
                }`}
              >
                {card.landmark}
              </p>
            </PassBlock>
          ) : null}

          {(card.instruction || map) && (
            <PassBlock>
              {card.instruction && (
                <p className="break-words text-lead">
                  <span className="font-bold">Note:</span> {card.instruction}
                </p>
              )}
              {map && (
                <LinkButton
                  variant="secondary"
                  href={map}
                  icon={<NavigationArrowIcon aria-hidden="true" weight="bold" size={26} className="shrink-0" />}
                >
                  Open map
                </LinkButton>
              )}
            </PassBlock>
          )}

          {nothing && (
            <PassBlock>
              {/* Only under GO: the other verdicts already say whom to call, or not to go. */}
              <p className="text-lead">
                No directions yet.{verdict.tone === "go" && ` Call ${card.buyerPhone ? buyer : card.vendorName} to ask.`}
              </p>
            </PassBlock>
          )}

          {callFirst ? people : pinEntry}
          {callFirst ? pinEntry : people}
        </>
      )}
    </article>
  );
}

/** The same shape as the loaded pass (verdict, barrier, two blocks), so little moves when it arrives. */
export function RiderSkeleton({ slow }: { slow: boolean }) {
  const bar = "rounded-control bg-ink/10";
  const block = "border-t-2 border-dashed border-ink px-[20px] py-5";
  return (
    <div aria-busy="true">
      <article className="overflow-hidden rounded-pass border-2 border-ink bg-ground">
        <header className="px-[20px] pb-5 pt-4">
          <div className={`${bar} h-6 w-1/2`} />
          <div className={`${bar} mt-2 h-[5.7rem]`} />
          <div className={`${bar} mt-2 h-[1.875rem] w-2/3`} />
          <div className={`${bar} mt-2 h-12`} />
        </header>
        <div className="px-[20px]">
          <Barrier state="down" className="mb-3 mt-3 opacity-40" />
        </div>
        <div className={block}>
          <div className={`${bar} h-14`} />
        </div>
        <div className={block}>
          <div className={`${bar} h-24`} />
        </div>
      </article>
      <p role="status" className="mt-4 min-h-6 text-ink-soft">
        {slow ? "Still loading. Your connection may be slow." : ""}
      </p>
    </div>
  );
}
