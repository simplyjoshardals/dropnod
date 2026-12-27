"use client";

import { BellSlashIcon } from "@/components/icons/BellSlashIcon";
import { CheckCircleIcon } from "@/components/icons/CheckCircleIcon";
import { useEffect, useRef, useState } from "react";
import { Notice } from "@/components/Notice";
import type { WithdrawOutcome } from "@/lib/client/contact";
import type { VendorCard } from "@/shared/card";

/**
 * Under the vendor's pass, only for a number that is on the opt-in list: "Stop contacting me". It is about the
 * vendor's number, not this pass, so it sits outside it. Joining again is only possible from `/new`.
 */
export function ContactOptOut({
  optedIn,
  withdraw,
  onCard,
  onReload,
}: {
  optedIn: boolean;
  withdraw: () => Promise<WithdrawOutcome>;
  onCard: (card: VendorCard) => void;
  onReload: () => void;
}) {
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const confirmation = useRef<HTMLParagraphElement>(null);

  // The button has gone, so focus goes to the line that says what happened.
  useEffect(() => {
    if (done) confirmation.current?.focus();
  }, [done]);

  async function stop() {
    if (sending) return;
    setSending(true);
    setMessage(null);
    const outcome = await withdraw();
    setSending(false);
    switch (outcome.kind) {
      case "withdrawn":
        setDone(true);
        onCard(outcome.card);
        break;
      case "reload":
        onReload();
        break;
      case "failed":
        setMessage(outcome.message);
    }
  }

  if (!optedIn && !done) return null;

  return (
    <section aria-label="Messages from DropNod" className="mt-4 flex flex-col gap-2 px-[4px]">
      {optedIn && !done ? (
        <>
          <p className="text-pretty text-ink-soft">DropNod may message you on WhatsApp about new features.</p>
          {message && <Notice>{message}</Notice>}
          <button
            type="button"
            onClick={stop}
            disabled={sending}
            aria-busy={sending}
            className="flex min-h-12 w-fit items-center gap-2 font-bold underline underline-offset-4 disabled:cursor-wait"
          >
            <BellSlashIcon aria-hidden="true" weight="bold" size={22} className="shrink-0" />
            {sending ? "Removing…" : "Stop contacting me"}
          </button>
        </>
      ) : (
        <p ref={confirmation} tabIndex={-1} className="flex items-start gap-2 text-pretty font-bold">
          <CheckCircleIcon aria-hidden="true" weight="fill" size={24} className="mt-0.5 shrink-0" />
          <span>Done. Your number is off the list.</span>
        </p>
      )}
    </section>
  );
}
