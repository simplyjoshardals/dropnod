"use client";

import { CheckIcon } from "@phosphor-icons/react/dist/ssr";
import { type SubmitEvent, useEffect, useRef, useState } from "react";
import { Button } from "@/components/Button";
import { Notice } from "@/components/Notice";
import { PassBlock } from "@/components/PassBlock";
import type { DeliverOutcome } from "@/lib/client/deliver";
import type { RiderCard } from "@/shared/card";
import { MAX_PIN_TRIES } from "@/shared/status";

export const ALL_DIGITS_MESSAGE = "Enter all 4 digits.";
const triesText = (n: number) => `${n} ${n === 1 ? "try" : "tries"} left`;

/** `counts`: the text already says how many tries are left, so the line under the box is left out. */
type Message = { tone: "wait" | "stop"; text: string; counts?: boolean };

/**
 * The rider types the customer's 4-digit PIN and confirms. The phone's number keyboard opens, only digits
 * are kept (so "0042" stays "0042"), and nothing is sent until the button is pressed, so a typo never
 * costs a try. A wrong PIN clears the box; a failure to reach the server keeps the digits.
 */
export function PinEntry({
  triesLeft,
  vendorName,
  buyerName,
  deliver,
  onDelivered,
  onChanged,
}: {
  triesLeft: number;
  vendorName: string;
  buyerName: string;
  deliver: (pin: string) => Promise<DeliverOutcome>;
  onDelivered: (card: RiderCard) => void;
  onChanged: () => void;
}) {
  const [pin, setPin] = useState("");
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);
  /** What the server last said was left. The card's own number can only be higher or equal. */
  const [told, setTold] = useState<number | null>(null);
  const [focusTick, setFocusTick] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const busy = useRef(false);

  const tries = Math.min(triesLeft, told ?? MAX_PIN_TRIES);
  const showTries = tries < MAX_PIN_TRIES && !message?.counts;

  useEffect(() => {
    if (focusTick > 0) input.current?.focus();
  }, [focusTick]);

  function type(value: string) {
    if (busy.current) return; // the box stays editable while checking (see submit), so ignore typing here
    setPin(value.replace(/\D/g, "").slice(0, 4));
    setMessage(null);
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (busy.current) return;
    if (pin.length !== 4) {
      setMessage({ tone: "wait", text: ALL_DIGITS_MESSAGE });
      setFocusTick((n) => n + 1);
      return;
    }
    busy.current = true;
    // iPhones only raise the keyboard for a focus that happens inside the tap itself, so keep the box focused
    // now, before the answer arrives. The box is not read-only for the same reason.
    input.current?.focus();
    setSending(true);
    setMessage(null);
    const outcome = await deliver(pin);
    busy.current = false;
    setSending(false);
    switch (outcome.kind) {
      case "delivered":
        onDelivered(outcome.card);
        break;
      case "wrong":
        setTold(outcome.triesLeft);
        setPin("");
        if (outcome.triesLeft > 0) {
          setMessage({ tone: "wait", text: `That PIN is not correct. ${triesText(outcome.triesLeft)}.`, counts: true });
          setFocusTick((n) => n + 1);
        }
        break;
      case "locked":
        setTold(0);
        break;
      case "invalid":
        setMessage({ tone: "wait", text: ALL_DIGITS_MESSAGE });
        setFocusTick((n) => n + 1);
        break;
      case "not-recorded":
        setMessage({ tone: "wait", text: outcome.message });
        break;
      case "changed":
        onChanged();
    }
  }

  if (tries <= 0) {
    return (
      <PassBlock title="Customer’s PIN">
        <Notice tone="stop">PIN locked. Ask {vendorName} to confirm the delivery.</Notice>
      </PassBlock>
    );
  }

  return (
    <PassBlock title="Customer’s PIN">
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <p>
          Ask {buyerName} for the 4-digit PIN on their pass. Enter it only when you hand over the parcel.
        </p>
        <label htmlFor="rider-pin" className="sr-only">
          Customer’s PIN, 4 digits
        </label>
        <input
          ref={input}
          id="rider-pin"
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete="off"
          enterKeyHint="done"
          value={pin}
          onChange={(e) => type(e.target.value)}
          aria-describedby={showTries ? "rider-pin-tries" : undefined}
          className="w-full rounded-control border-2 border-ink bg-paper px-4 py-3 text-center font-display text-[length:min(2.5rem,14vw)] leading-normal tracking-[0.35em] text-ink"
        />
        {showTries && (
          <p id="rider-pin-tries" className={`font-bold ${tries <= 2 ? "text-stop" : ""}`}>
            {triesText(tries)}.
          </p>
        )}
        {message && <Notice tone={message.tone}>{message.text}</Notice>}
        <Button
          type="submit"
          icon={<CheckIcon aria-hidden="true" weight="bold" size={26} className="shrink-0" />}
          disabled={sending}
          aria-busy={sending}
          // Pressing the button must not take focus from the box, or the phone's keyboard closes.
          onMouseDown={(e) => e.preventDefault()}
        >
          {sending ? "Checking…" : "Confirm delivery"}
        </Button>
      </form>
    </PassBlock>
  );
}
