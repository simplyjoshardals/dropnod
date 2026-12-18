"use client";

import { NavigationArrowIcon } from "@phosphor-icons/react/dist/ssr";
import { Barrier } from "@/components/Barrier";
import { ContactBlock } from "@/components/ContactBlock";
import { LinkButton } from "@/components/LinkButton";
import { PassBlock } from "@/components/PassBlock";
import { RiderBlock } from "@/components/RiderBlock";
import { type ShareLinks, ShareButtons } from "@/components/ShareButtons";
import { type Verdict, VerdictHeader } from "@/components/VerdictHeader";
import { directionsUrl } from "@/lib/client/maps";
import type { RiderDetails, RiderOutcome } from "@/lib/client/rider";
import { firstName } from "@/lib/client/share";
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
        return { word: "PIN locked", tone: "stop", line: `${rider} used all 5 tries. Only you can close this pass now.` };
      }
      return passed
        ? { word: "Time passed", tone: "wait", line: `The time was ${when}. It is not delivered yet.` }
        : { word: "Expected", tone: "go", line: `${buyer} confirmed.` };
  }
}

/**
 * The vendor's view of one pass: it shows the pass, adds or swaps the rider, and sends the links again. The other
 * actions (answer a new time, cancel, close without a PIN) come in later tasks. `links` are full addresses, ready
 * to send. `saveRider` makes the call; `onCard` puts a newer card on screen; `onReload` loads the real state again.
 */
export function VendorPass({
  card,
  links,
  saveRider,
  onCard,
  onReload,
}: {
  card: VendorCard;
  links: ShareLinks;
  saveRider: (version: number, rider: RiderDetails) => Promise<RiderOutcome>;
  onCard: (card: VendorCard) => void;
  onReload: () => void;
}) {
  const verdict = vendorVerdict(card);
  const buyer = firstName(card.buyerName);
  const open = card.status !== "DELIVERED" && card.status !== "CANCELLED";
  const map = directionsUrl(card.lat, card.lng);
  const hasDirections = Boolean(card.landmark || card.gateCode || card.instruction || map);
  // Whether the link was opened only matters while the delivery can still happen.
  const opened = !open ? undefined : card.buyerSeenAt ? `Opened ${moment(card.buyerSeenAt, card.serverNow)}.` : "Not opened yet.";
  // The time is in the header once: in the reason line when it is over, otherwise here. A new time has its own block.
  const showTime = open && card.status !== "RESCHEDULE_REQUESTED" && card.serverNow < card.windowEnd;

  return (
    <article className="overflow-hidden rounded-pass border-2 border-ink bg-ground">
      <VerdictHeader
        verdict={verdict}
        passNo={card.passNo}
        small={`${card.item} for ${card.buyerName}${showTime ? ` · ${sentence(whenText(card))}` : ""}`}
      />

      <div className="px-[20px]">
        <Barrier state={restingBarrier(card.status)} className="mb-3 mt-3" />
      </div>

      {card.status === "RESCHEDULE_REQUESTED" && card.reschedule && (
        <PassBlock title="Time they asked for">
          {card.reschedule.windowStart !== null && (
            <p className="font-display text-window uppercase leading-none">
              <span className="whitespace-nowrap">{sentence(formatDay(card.reschedule.windowStart, card.serverNow))},</span>{" "}
              <span className="whitespace-nowrap">{formatWindow(card.reschedule.windowStart)}</span>
            </p>
          )}
          {card.reschedule.note && <p className="break-words text-lead">{card.reschedule.note}</p>}
          <p className="text-ink-soft">It was set for {whenText(card)}.</p>
        </PassBlock>
      )}

      {card.buyerPhone ? (
        <ContactBlock name={buyer} role="your customer" phone={card.buyerPhone} note={opened} />
      ) : (
        <PassBlock>
          <h2 className="break-words text-lead">
            <span className="font-bold">{buyer}</span>
            <span className="text-ink-soft">, your customer</span>
          </h2>
          {opened && <p className="text-ink-soft">{opened}</p>}
        </PassBlock>
      )}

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
        <PassBlock title="Send again">
          <ShareButtons card={card} links={links} now={card.serverNow} showOwn={false} />
        </PassBlock>
      )}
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
