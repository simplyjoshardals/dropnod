"use client";

import { NavigationArrowIcon } from "@/components/icons/NavigationArrowIcon";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { AnswerBlock, AnswerFollowUp, ChangeTimeBlock, type Followed } from "@/components/AnswerBlock";
import { Barrier } from "@/components/Barrier";
import { CloseBlock, DeleteBlock } from "@/components/CloseBlock";
import { ContactBlock } from "@/components/ContactBlock";
import { LinkButton } from "@/components/LinkButton";
import { PassBlock } from "@/components/PassBlock";
import { RiderBlock } from "@/components/RiderBlock";
import { type ShareLinks, ShareButtons } from "@/components/ShareButtons";
import { type Verdict, VerdictHeader } from "@/components/VerdictHeader";
import { directionsUrl } from "@/lib/client/maps";
import type { RiderDetails, RiderOutcome } from "@/lib/client/rider";
import { firstName } from "@/lib/client/share";
import type { VendorAnswers } from "@/lib/client/vendorAnswer";
import type { VendorCloses } from "@/lib/client/vendorClose";
import { restingBarrier } from "@/shared/barrier";
import type { VendorCard } from "@/shared/card";
import { formatDay, formatTime, formatWindow } from "@/shared/lagos";

const sentence = (text: string) => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
const whenText = (card: VendorCard) => `${formatDay(card.windowStart, card.serverNow)}, ${formatWindow(card.windowStart)}`;
const moment = (ts: number, now: number) => `${formatDay(ts, now)}, ${formatTime(ts)}`;

/** What the vendor needs to know first, in the words of DESIGN.md. */
export function vendorVerdict(card: VendorCard): Verdict {
  const buyer = firstName(card.buyerName);
  const passed = card.serverNow >= card.windowEnd;
  const when = whenText(card);

  switch (card.status) {
    case "CANCELLED":
      return { word: "Cancelled", tone: "stop", line: "You cancelled this delivery." };
    case "DELIVERED":
      if (card.delivered?.via === "NO_PIN") {
        return {
          word: "Delivered without PIN",
          tone: "wait",
          line: `Closed ${moment(card.delivered.at, card.serverNow)}. Reason: ${card.delivered.reason ?? "none given"}.`,
        };
      }
      return {
        word: "Delivered",
        tone: "go",
        line: card.delivered ? `With the customer’s PIN, ${moment(card.delivered.at, card.serverNow)}.` : "With the customer’s PIN.",
      };
    case "RESCHEDULE_REQUESTED":
      return { word: "Wants a new time", tone: "wait", line: `${buyer} asked to move this delivery.` };
    case "AWAITING_BUYER":
      return passed
        ? { word: "Time passed", tone: "wait", line: `${buyer} did not reply before ${when}.` }
        : { word: "No reply", tone: "wait", line: `${buyer} has not said yes yet.` };
    case "CONFIRMED":
      if (card.pinLocked) {
        const rider = card.rider ? firstName(card.rider.name) : "The rider";
        return { word: "PIN locked", tone: "stop", line: `${rider} used all 5 tries. Only you can mark it delivered or cancel it.` };
      }
      return passed
        ? { word: "Time passed", tone: "wait", line: `The time was ${when}. It is not delivered yet.` }
        : { word: "Confirmed", tone: "go", line: `${buyer} confirmed.` };
  }
}

/**
 * The vendor's view of one pass: it shows the pass, answers a new time or changes the time, adds or swaps the rider,
 * sends the links again, and ends the pass: cancel it, close it without the PIN, or delete it. `links` are full
 * addresses, ready to send. `saveRider`, `answers` and `closes` make the calls; `onCard` puts a newer card on screen;
 * `onDeleted` says the pass is gone; `onReload` loads the real state again. `refreshed` counts the times the pass was read from the server again: the next step
 * shown after an answer is dropped then, since the customer may have answered it by now.
 */
export function VendorPass({
  card,
  links,
  saveRider,
  answers,
  closes,
  refreshed,
  onCard,
  onDeleted,
  onReload,
}: {
  card: VendorCard;
  links: ShareLinks;
  saveRider: (version: number, rider: RiderDetails) => Promise<RiderOutcome>;
  answers: VendorAnswers;
  closes: VendorCloses;
  refreshed: number;
  onCard: (card: VendorCard) => void;
  onDeleted: () => void;
  onReload: () => void;
}) {
  // What the vendor's last answer was, so telling the customer comes first. Opening a form clears it, and so does
  // reading the pass from the server again (`at` is the count when it was saved), which may show the customer answered.
  const [last, setLast] = useState<(Followed & { at: number }) | null>(null);
  const followed = last && last.at === refreshed ? last : null;
  const wiring = {
    answers,
    onReload,
    onOpen: () => setLast(null),
    onFollow: (kind: Followed["kind"], next: VendorCard) => {
      setLast({ kind, id: Date.now(), at: refreshed });
      onCard(next);
    },
  };
  const verdict = vendorVerdict(card);
  const buyer = firstName(card.buyerName);
  const open = card.status !== "DELIVERED" && card.status !== "CANCELLED";

  // After the pass is cancelled or closed, the buttons that were pressed are gone: focus goes to the new verdict.
  const heading = useRef<HTMLHeadingElement>(null);
  const [closedTick, setClosedTick] = useState(0);
  useEffect(() => {
    if (closedTick > 0) heading.current?.focus();
  }, [closedTick]);
  const closing = {
    closes,
    onClosed: (next: VendorCard) => {
      onCard(next);
      setClosedTick((tick) => tick + 1);
    },
    onChanged: (next: VendorCard) => wiring.onFollow("changed", next),
    onReload,
  };
  // A locked PIN means only the vendor can close the pass, so closing it comes first, under the barrier.
  const locked = open && card.status === "CONFIRMED" && card.pinLocked;
  const map = directionsUrl(card.lat, card.lng);
  const hasDirections = Boolean(card.landmark || card.gateCode || card.instruction || map);
  // Whether the link was opened only matters while the delivery can still happen.
  const opened = !open ? undefined : card.buyerSeenAt ? `Opened ${moment(card.buyerSeenAt, card.serverNow)}.` : `${buyer} has not opened the link.`;
  // The time is in the header once: in the reason line when it says the time is over, otherwise here (a locked PIN's
  // line does not). A new time has its own block.
  const passed = card.serverNow >= card.windowEnd;
  const showTime = open && card.status !== "RESCHEDULE_REQUESTED" && (!passed || (card.status === "CONFIRMED" && card.pinLocked));

  // “Change time” goes in the customer's block, after Call, while no request is waiting (then “Set another time” does it).
  const canChangeTime = open && card.status !== "RESCHEDULE_REQUESTED";
  const customer = (change: ReactNode) =>
    card.buyerPhone ? (
      <ContactBlock name={buyer} role="your customer" phone={card.buyerPhone} note={opened}>
        {change}
      </ContactBlock>
    ) : (
      <PassBlock>
        <h2 className="break-words text-lead">
          <span className="font-bold">{buyer}</span>
          <span className="text-ink-soft">, your customer</span>
        </h2>
        {opened && <p className="text-ink-soft">{opened}</p>}
        {change}
      </PassBlock>
    );

  return (
    <article className="overflow-hidden rounded-pass border-2 border-ink bg-ground">
      <VerdictHeader
        verdict={verdict}
        headingRef={heading}
        passNo={card.passNo}
        small={`${card.item} for ${card.buyerName}${showTime ? ` · ${sentence(whenText(card))}` : ""}`}
      />

      <div className="px-[20px]">
        <Barrier state={restingBarrier(card.status)} className="mb-3 mt-3" />
      </div>

      {open && followed && <AnswerFollowUp key={followed.id} followed={followed} card={card} links={links} />}

      {locked && <CloseBlock card={card} {...closing} />}

      <AnswerBlock card={card} {...wiring} />

      {canChangeTime ? <ChangeTimeBlock card={card} {...wiring}>{customer}</ChangeTimeBlock> : customer(null)}

      {open && (
        <RiderBlock card={card} links={links} save={(rider) => saveRider(card.version, rider)} onCard={onCard} onReload={onReload} />
      )}

      {open && (
        <PassBlock title="Where the rider stops">
          {hasDirections ? (
            <>
              {card.landmark && <p className="break-words text-lead">{card.landmark}</p>}
              {card.gateCode && (
                <p>
                  Gate code: <strong>{card.gateCode}</strong>
                </p>
              )}
              {card.instruction && <p className="break-words">{card.instruction}</p>}
              {map && (
                <LinkButton
                  variant="secondary"
                  href={map}
                  icon={<NavigationArrowIcon aria-hidden="true" weight="bold" size={26} className="shrink-0" />}
                >
                  Open map
                </LinkButton>
              )}
            </>
          ) : (
            <p className="text-lead">{buyer} has not added directions yet.</p>
          )}
        </PassBlock>
      )}

      {open && (
        <PassBlock title="Send the links again">
          <ShareButtons card={card} links={links} now={card.serverNow} showOwn={false} />
        </PassBlock>
      )}

      {open && !locked && <CloseBlock card={card} {...closing} />}

      <DeleteBlock card={card} closes={closes} open={open} onDeleted={onDeleted} onChanged={closing.onChanged} onReload={onReload} />
    </article>
  );
}

/** The same shape as the loaded pass (verdict, barrier, two blocks), so little moves when it arrives. */
export function VendorSkeleton({ slow }: { slow: boolean }) {
  const bar = "rounded-control bg-ink/10";
  const block = "border-t-2 border-dashed border-ink px-[20px] py-5";
  return (
    <div aria-busy="true">
      <article className="overflow-hidden rounded-pass border-2 border-ink bg-ground">
        <header className="px-[20px] pb-4 pt-4">
          <div className={`${bar} h-6 w-1/2`} />
          <div className={`${bar} mt-2 h-[3.8rem]`} />
          <div className={`${bar} mt-2 h-[1.875rem] w-2/3`} />
          <div className={`${bar} mt-2 h-6 w-1/2`} />
        </header>
        <div className="px-[20px]">
          <Barrier state="down" className="mb-3 mt-3 opacity-40" />
        </div>
        <div className={block}>
          <div className={`${bar} h-[8rem]`} />
        </div>
        <div className={block}>
          <div className={`${bar} h-[8rem]`} />
        </div>
      </article>
      <p role="status" className="mt-4 min-h-6 text-ink-soft">
        {slow ? "Still loading. Your connection may be slow." : ""}
      </p>
    </div>
  );
}
