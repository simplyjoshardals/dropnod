"use client";

import { WarningIcon } from "@phosphor-icons/react/dist/ssr";
import { type SubmitEvent, useEffect, useRef, useState } from "react";
import { Button } from "@/components/Button";
import { Notice } from "@/components/Notice";
import { PassBlock } from "@/components/PassBlock";
import { WhenPicker } from "@/components/WhenPicker";
import type { AnswerOutcome } from "@/lib/client/vendorAnswer";
import { firstName } from "@/lib/client/share";
import type { VendorCard } from "@/shared/card";

/** The id the form takes focus on when it opens: it can open a long way down the page. */
export const MOVE_ID = "move-time";

/** Shown when the server refuses something that the picker is not to blame for. */
export const CHECK_MESSAGE = "Check the time, then try again.";

/**
 * The vendor's “Set another time” form: a day and a window, nothing chosen at first. It is the same answer whether
 * a request is waiting or not. `move` makes the call; `onFollow` says it ended (saved, or the pass changed) and hands
 * over the newer card; `onReload` loads the real state when the change is no longer possible; `onClose` goes back.
 * What was picked stays after a failed send.
 */
export function MoveTimeForm({
  card,
  move,
  onFollow,
  onReload,
  onClose,
}: {
  card: VendorCard;
  move: (version: number, windowStart: number | null) => Promise<AnswerOutcome>;
  onFollow: (kind: "moved" | "changed", card: VendorCard) => void;
  onReload: () => void;
  onClose: () => void;
}) {
  const [picked, setPicked] = useState<number | null>(null);
  const [error, setError] = useState<string | undefined>();
  const [message, setMessage] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [focusTick, setFocusTick] = useState(0);
  const form = useRef<HTMLFormElement>(null);
  const buyer = firstName(card.buyerName);

  useEffect(() => {
    document.getElementById(MOVE_ID)?.focus();
  }, []);

  // After an error, move to the picker (as on /new).
  useEffect(() => {
    if (focusTick === 0) return;
    const bad = form.current?.querySelector<HTMLElement>('[aria-invalid="true"], fieldset[aria-describedby] input');
    bad?.focus();
    bad?.scrollIntoView?.({ block: "center" });
  }, [focusTick]);

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending) return;
    setSending(true);
    setMessage(null);
    setError(undefined);
    const outcome = await move(card.version, picked);
    setSending(false);
    switch (outcome.kind) {
      case "saved":
        onFollow("moved", outcome.card);
        break;
      case "changed":
        onFollow("changed", outcome.card);
        break;
      case "invalid": {
        const text = outcome.fields.windowStart;
        if (text) setError(text);
        else setMessage(CHECK_MESSAGE);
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
    <PassBlock id={MOVE_ID} title="Set another time">
      <p className="flex items-start gap-2 font-bold">
        <WarningIcon aria-hidden="true" weight="fill" size={22} className="mt-0.5 shrink-0" />
        {buyer} will be asked to say yes to the new time.
      </p>
      <form
        ref={form}
        onSubmit={submit}
        onChange={() => {
          setMessage(null);
          setError(undefined);
        }}
        noValidate
        className="flex flex-col gap-4"
      >
        <WhenPicker
          value={picked}
          onChange={(start) => {
            setPicked(start);
            setMessage(null);
            setError(undefined);
          }}
          error={error}
        />
        {message && <Notice>{message}</Notice>}
        <Button type="submit" disabled={sending} aria-busy={sending}>
          {sending ? "Saving…" : "Set this time"}
        </Button>
        <Button type="button" variant="secondary" onClick={onClose} disabled={sending}>
          Go back
        </Button>
      </form>
    </PassBlock>
  );
}
