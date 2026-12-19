"use client";

import { type SubmitEvent, useEffect, useRef, useState } from "react";
import { Button } from "@/components/Button";
import { Field } from "@/components/Field";
import { Notice } from "@/components/Notice";
import { PassBlock } from "@/components/PassBlock";
import { WhenPicker } from "@/components/WhenPicker";
import { RESCHEDULE_MESSAGES, type RescheduleDetails, type RescheduleOutcome } from "@/lib/client/reschedule";
import type { CustomerCard } from "@/shared/card";

/** The id the form takes focus on when it opens: it can open a long way down the page. */
export const RESCHEDULE_ID = "reschedule";

type BoxName = "windowStart" | "note";
type Errors = Partial<Record<BoxName, string>>;

/** Shown when the server refuses something that no box is to blame for. */
export const CHECK_MESSAGE = "Check your request, then try again.";

const isBox = (name: string): name is BoxName => name === "windowStart" || name === "note";

/**
 * The customer's "I need a new time" form: a day and time, a note, or both. `request` makes the call; `onAsked`
 * says a request was saved; `onCard` puts a newer card on screen; `onReload` loads the real state again when a
 * request is no longer possible; `onClose` goes back without asking. Nothing is chosen at first, and what was
 * typed stays after a failed send.
 */
export function RescheduleBlock({
  card,
  request,
  onCard,
  onAsked,
  onReload,
  onClose,
}: {
  card: CustomerCard;
  request: (version: number, details: RescheduleDetails) => Promise<RescheduleOutcome>;
  onCard: (card: CustomerCard) => void;
  onAsked: () => void;
  onReload: () => void;
  onClose: () => void;
}) {
  const [picked, setPicked] = useState<number | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [message, setMessage] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [focusTick, setFocusTick] = useState(0);
  const form = useRef<HTMLFormElement>(null);

  useEffect(() => {
    document.getElementById(RESCHEDULE_ID)?.focus();
  }, []);

  // After an error, move to the first box that needs fixing (as on /new).
  useEffect(() => {
    if (focusTick === 0) return;
    const bad = form.current?.querySelector<HTMLElement>('[aria-invalid="true"], fieldset[aria-describedby] input');
    bad?.focus();
    bad?.scrollIntoView?.({ block: "center" });
  }, [focusTick]);

  function edited() {
    setMessage(null);
    setErrors((e) => (Object.keys(e).length === 0 ? e : {}));
  }

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending) return;
    const note = String(new FormData(event.currentTarget).get("note") ?? "");
    setSending(true);
    setMessage(null);
    setErrors({});
    const outcome = await request(card.version, { windowStart: picked, note });
    setSending(false);
    switch (outcome.kind) {
      case "done":
        onAsked();
        onCard(outcome.card);
        break;
      case "changed":
        // Keep what was typed. The screen above now shows the pass as it really is.
        setMessage(RESCHEDULE_MESSAGES.changed);
        onCard(outcome.card);
        break;
      case "invalid": {
        const found: Errors = {};
        for (const [name, text] of Object.entries(outcome.fields)) if (isBox(name)) found[name] = text;
        if (Object.keys(found).length === 0) setMessage(CHECK_MESSAGE);
        setErrors(found);
        setFocusTick((tick) => tick + 1);
        break;
      }
      case "failed":
        setMessage(outcome.message);
        break;
      case "reload":
        onReload();
    }
  }

  return (
    <PassBlock id={RESCHEDULE_ID} title="Ask for a new time">
      <p className="break-words">Choose a new time, write a note, or both. {card.vendorName} will answer.</p>
      <form ref={form} onSubmit={submit} onChange={edited} noValidate className="flex flex-col gap-4">
        <WhenPicker
          value={picked}
          onChange={(start) => {
            setPicked(start);
            edited();
          }}
          error={errors.windowStart}
        />
        <Field
          label={`Message for ${card.vendorName}`}
          optional
          hint="Example: only after 4pm"
          name="note"
          autoComplete="off"
          error={errors.note}
        />
        {message && <Notice>{message}</Notice>}
        <Button type="submit" disabled={sending} aria-busy={sending}>
          {sending ? "Sending…" : "Send request"}
        </Button>
        <Button type="button" variant="secondary" onClick={onClose} disabled={sending}>
          Go back
        </Button>
      </form>
    </PassBlock>
  );
}
