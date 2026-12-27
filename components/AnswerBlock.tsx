"use client";

import { CheckIcon } from "@/components/icons/CheckIcon";
import { WhatsappLogoIcon } from "@/components/icons/WhatsappLogoIcon";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Button } from "@/components/Button";
import { LinkButton } from "@/components/LinkButton";
import { CHECK_MESSAGE, MoveTimeForm } from "@/components/MoveTimeForm";
import { Notice } from "@/components/Notice";
import { PassBlock } from "@/components/PassBlock";
import type { ShareLinks } from "@/components/ShareButtons";
import { firstName, newTimeMessage, type NewTimeKind, whatsappUrl } from "@/lib/client/share";
import { ANSWER_MESSAGES, type VendorAnswers } from "@/lib/client/vendorAnswer";
import type { VendorCard } from "@/shared/card";
import { formatDay, formatWindow } from "@/shared/lagos";

const sentence = (text: string) => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
const whenOf = (card: VendorCard) => `${formatDay(card.windowStart, card.serverNow)}, ${formatWindow(card.windowStart)}`;

/** What happened last, so the next step can come first on the page. `id` makes each one a new block (and takes focus). */
export type Followed = { id: number; kind: NewTimeKind } | { id: number; kind: "changed" };

/** What the three answer components need from the screen. */
export interface AnswerWiring {
  answers: VendorAnswers;
  /** An answer ended. `next` is the card to show. */
  onFollow: (kind: Followed["kind"], next: VendorCard) => void;
  /** The vendor opened a form: what the last answer said is old now. */
  onOpen: () => void;
  onReload: () => void;
}

/**
 * The vendor's answer to “I need a new time”, inside the block that shows the time they asked for: approve it,
 * keep the old time, or set another time (the form opens under the request, which stays on screen). A note-only
 * request has no time to approve, so there is no Approve. Nothing is saved until a button is pressed; a card that
 * is not waiting on an answer shows nothing here.
 */
export function AnswerBlock({ card, answers, onFollow, onOpen, onReload }: { card: VendorCard } & AnswerWiring) {
  const [moving, setMoving] = useState(false);
  const [backedOut, setBackedOut] = useState(false); // so focus returns to the button that opened the form
  const [busy, setBusy] = useState<"approve" | "decline" | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const request = card.status === "RESCHEDULE_REQUESTED" ? card.reschedule : null;
  if (!request) return null;

  const asked = request.windowStart;
  const buyer = firstName(card.buyerName);

  async function run(kind: "approve" | "decline") {
    if (busy) return;
    if (kind === "approve" && asked === null) return;
    setBusy(kind);
    setMessage(null);
    const outcome = kind === "approve" && asked !== null ? await answers.approve(card.version, asked) : await answers.decline(card.version, card.windowStart);
    setBusy(null);
    switch (outcome.kind) {
      case "saved":
        onFollow(kind === "approve" ? "approved" : "kept", outcome.card);
        break;
      case "changed":
        onFollow("changed", outcome.card);
        break;
      case "invalid":
        // The server refused the time they asked for (it has passed, or this pass is too old for it). Its words say what to do.
        setMessage(outcome.fields.windowStart ?? CHECK_MESSAGE);
        break;
      case "failed":
        setMessage(outcome.message);
        break;
      case "reload":
        onReload();
    }
  }

  return (
    <>
      <PassBlock title={asked !== null ? "Time they asked for" : "Their request"}>
        {asked !== null && (
          <p className="font-display text-window uppercase leading-none">
            <span className="whitespace-nowrap">{sentence(formatDay(asked, card.serverNow))},</span>{" "}
            <span className="whitespace-nowrap">{formatWindow(asked)}</span>
          </p>
        )}
        {request.note && <p className="break-words text-lead">{request.note}</p>}
        <p className="text-pretty text-ink-soft">It was set for {whenOf(card)}.</p>
        {!moving && (
          <>
            {message && <Notice>{message}</Notice>}
            {asked !== null && (
              <Button type="button" onClick={() => run("approve")} disabled={busy !== null} aria-busy={busy === "approve"}>
                {busy === "approve" ? "Saving…" : "Approve this time"}
              </Button>
            )}
            <Button
              type="button"
              variant={asked === null ? "primary" : "secondary"}
              onClick={() => {
                onOpen();
                setMessage(null);
                setBackedOut(false);
                setMoving(true);
              }}
              autoFocus={backedOut}
              onBlur={() => setBackedOut(false)}
              disabled={busy !== null}
            >
              Set another time
            </Button>
            <Button type="button" variant="secondary" onClick={() => run("decline")} disabled={busy !== null} aria-busy={busy === "decline"}>
              {busy === "decline" ? "Saving…" : "Keep the old time"}
            </Button>
            <p className="text-pretty text-ink-soft">If you keep the old time, {buyer} needs to say yes to it.</p>
          </>
        )}
      </PassBlock>
      {moving && (
        <MoveTimeForm
          card={card}
          move={answers.move}
          onFollow={(kind, next) => {
            setMoving(false);
            onFollow(kind, next);
          }}
          onReload={onReload}
          onClose={() => {
            setBackedOut(true);
            setMoving(false);
          }}
        />
      )}
    </>
  );
}

/**
 * For a pass with no request waiting: one button, “Change time”, that opens the same form. It goes inside the
 * customer's block, after Call, as “Change rider” goes inside the rider's: it is the one change that belongs to
 * that person, and a block with only a button looked lost. `children` draws the customer's block around the button
 * it is given (or none, while the form is open, which then comes right under it). The button has no time of its
 * own on screen: the header already says it.
 */
export function ChangeTimeBlock({
  card,
  answers,
  onFollow,
  onOpen,
  onReload,
  children,
}: { card: VendorCard; children: (change: ReactNode) => ReactNode } & AnswerWiring) {
  const [editing, setEditing] = useState(false);
  const [backedOut, setBackedOut] = useState(false); // so focus returns to “Change time”
  if (!editing) {
    return children(
      <Button
        type="button"
        variant="secondary"
        onClick={() => {
          onOpen();
          setBackedOut(false);
          setEditing(true);
        }}
        autoFocus={backedOut}
        onBlur={() => setBackedOut(false)}
      >
        Change time
      </Button>,
    );
  }
  return (
    <>
      {children(null)}
      <MoveTimeForm
        card={card}
        move={answers.move}
        onFollow={(kind, next) => {
          setEditing(false);
          onFollow(kind, next);
        }}
        onReload={onReload}
        onClose={() => {
          setBackedOut(true);
          setEditing(false);
        }}
      />
    </>
  );
}

/**
 * What the vendor does next, in a block of its own above the rest (as after a rider swap): tell the customer. An
 * answer is not finished until they know. `card` is the card after the answer. If the pass changed instead, a
 * notice says so (the card on screen is already the newer one).
 */
export function AnswerFollowUp({ followed, card, links }: { followed: Followed; card: VendorCard; links: ShareLinks }) {
  const saved = useRef<HTMLParagraphElement>(null);

  // The buttons that were pressed are gone, so move focus to what replaces them.
  useEffect(() => {
    saved.current?.focus();
  }, []);

  if (followed.kind === "changed") {
    return (
      <PassBlock>
        <Notice>{ANSWER_MESSAGES.changed}</Notice>
      </PassBlock>
    );
  }

  const buyer = firstName(card.buyerName);
  const when = whenOf(card);
  const text = {
    approved: `Saved. ${buyer} is confirmed for ${when}.`,
    kept: `Saved. The time stays ${when}. ${buyer} needs to say yes to it.`,
    moved: `Saved. The new time is ${when}. ${buyer} needs to say yes to it.`,
  }[followed.kind];

  return (
    <PassBlock>
      <p ref={saved} tabIndex={-1} role="status" className="flex items-start gap-2 font-bold">
        <CheckIcon aria-hidden="true" weight="bold" size={22} className="mt-0.5 shrink-0" />
        <span className="text-pretty">{text}</span>
      </p>
      {card.rider && (
        <p className="text-pretty text-ink-soft">
          {followed.kind === "approved"
            ? "Your rider’s link still works."
            : `Your rider’s link still works. They will see the pass is waiting for ${buyer}.`}
        </p>
      )}
      <LinkButton
        href={whatsappUrl(card.buyerPhone, newTimeMessage(card, links.customer, card.serverNow, followed.kind))}
        icon={<WhatsappLogoIcon aria-hidden="true" weight="fill" size={26} className="shrink-0" />}
      >
        Send to {buyer}
      </LinkButton>
    </PassBlock>
  );
}
