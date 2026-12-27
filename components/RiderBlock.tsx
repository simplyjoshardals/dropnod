"use client";

import { CheckIcon } from "@/components/icons/CheckIcon";
import { WarningIcon } from "@/components/icons/WarningIcon";
import { WhatsappLogoIcon } from "@/components/icons/WhatsappLogoIcon";
import { type SubmitEvent, type SyntheticEvent, useEffect, useRef, useState } from "react";
import { Button } from "@/components/Button";
import { ContactBlock } from "@/components/ContactBlock";
import { Field } from "@/components/Field";
import { LinkButton } from "@/components/LinkButton";
import { Notice } from "@/components/Notice";
import { PassBlock } from "@/components/PassBlock";
import type { ShareLinks } from "@/components/ShareButtons";
import { RIDER_MESSAGES, type RiderDetails, type RiderOutcome } from "@/lib/client/rider";
import { firstName, riderMessage, whatsappUrl } from "@/lib/client/share";
import type { VendorCard } from "@/shared/card";
import { caretAfterSpacing, spacePhoneAsTyped } from "@/shared/phone";

type BoxName = "riderName" | "riderPhone";
type Errors = Partial<Record<BoxName, string>>;

/** Shown when the server refuses something that no box is to blame for. */
export const CHECK_MESSAGE = "Check the name and number, then try again.";

const isBox = (name: string): name is BoxName => name === "riderName" || name === "riderPhone";

/**
 * The vendor's rider: who it is, and “Add rider” or “Change rider”. Saving kills every earlier rider link,
 * so a saved swap ends on “Send to {rider}” in a block of its own above the rider: the swap is not finished
 * until the new rider has the new link.
 * `save` makes the call; `onCard` puts the newer card on screen; `onReload` loads the real state again
 * when a change is no longer possible. The boxes are not controlled, so the number can be spaced as it is typed.
 */
export function RiderBlock({
  card,
  links,
  save,
  onCard,
  onReload,
}: {
  card: VendorCard;
  /** Full addresses. `links.rider` is the link of the rider now on the pass. */
  links: ShareLinks;
  save: (rider: RiderDetails) => Promise<RiderOutcome>;
  onCard: (card: VendorCard) => void;
  onReload: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [backedOut, setBackedOut] = useState(false); // so focus returns to the button that opened the form
  const [errors, setErrors] = useState<Errors>({});
  const [message, setMessage] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const [focusTick, setFocusTick] = useState(0);
  const saved = useRef<HTMLParagraphElement>(null);
  const form = useRef<HTMLFormElement>(null);

  const rider = card.rider;
  const who = rider ? firstName(rider.name) : null;

  // After an error, move to the first box that needs fixing (as on /new).
  useEffect(() => {
    if (focusTick === 0) return;
    const bad = form.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    bad?.focus();
    bad?.scrollIntoView?.({ block: "center" });
  }, [focusTick]);

  // The Save button disappears with the form, so move focus to what replaces it.
  useEffect(() => {
    if (justSaved) saved.current?.focus();
  }, [justSaved]);

  function open() {
    setErrors({});
    setMessage(null);
    setJustSaved(false);
    setBackedOut(false);
    setEditing(true);
  }

  function typed(event: SyntheticEvent<HTMLFormElement>) {
    const target = event.target as HTMLInputElement;
    if (target.type === "tel") {
      // Space the number as it is typed (0803 123 4567), keeping the cursor where the person is typing.
      const before = target.value;
      const after = spacePhoneAsTyped(before);
      if (after !== before) {
        const caret = caretAfterSpacing(before, target.selectionStart ?? before.length, after);
        target.value = after;
        target.setSelectionRange(caret, caret);
      }
    }
    setMessage(null);
    const name = target.name;
    if (isBox(name)) setErrors((e) => (e[name] ? { ...e, [name]: undefined } : e));
  }

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending) return;
    const data = new FormData(event.currentTarget);
    setSending(true);
    setMessage(null);
    setErrors({});
    const outcome = await save({ name: String(data.get("riderName") ?? ""), phone: String(data.get("riderPhone") ?? "") });
    setSending(false);
    switch (outcome.kind) {
      case "saved":
        setEditing(false);
        setJustSaved(true);
        onCard(outcome.card);
        break;
      case "changed":
        // Keep what was typed. The warning now names the rider the pass really has.
        setMessage(RIDER_MESSAGES.changed);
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

  if (!editing) {
    // After a save, the next step comes first and has its own block: Call is not what the vendor does next.
    const next =
      justSaved && rider ? (
        <PassBlock>
          <p ref={saved} tabIndex={-1} role="status" className="flex items-start gap-2 font-bold">
            <CheckIcon aria-hidden="true" weight="bold" size={22} className="mt-0.5 shrink-0" />
            <span className="text-pretty">Saved. Earlier rider links no longer work. Send {who} the new one.</span>
          </p>
          <LinkButton
            href={whatsappUrl(rider.phone, riderMessage(card, links.rider, card.serverNow))}
            icon={<WhatsappLogoIcon aria-hidden="true" weight="fill" size={26} className="shrink-0" />}
          >
            Send to {who}
          </LinkButton>
        </PassBlock>
      ) : null;
    const change = (
      <Button type="button" variant="secondary" onClick={open} autoFocus={backedOut} onBlur={() => setBackedOut(false)}>
        {rider ? "Change rider" : "Add rider"}
      </Button>
    );
    return (
      <>
        {next}
        {rider ? (
          <ContactBlock name={who ?? ""} role="your rider" phone={rider.phone}>
            {change}
          </ContactBlock>
        ) : (
          <PassBlock>
            <p className="text-lead">No rider added yet.</p>
            {change}
          </PassBlock>
        )}
      </>
    );
  }

  return (
    <PassBlock title={rider ? "Change rider" : "Add a rider"}>
      {rider && (
        <p className="flex items-start gap-2 font-bold">
          <WarningIcon aria-hidden="true" weight="fill" size={22} className="mt-0.5 shrink-0" />
          {who} loses access to this pass as soon as you save.
        </p>
      )}
      <form ref={form} onSubmit={submit} onChange={typed} noValidate className="flex flex-col gap-4">
        <Field label="Rider’s name" name="riderName" autoComplete="off" autoCapitalize="words" autoFocus error={errors.riderName} />
        <Field
          label="Rider’s number"
          name="riderPhone"
          type="tel"
          inputMode="tel"
          autoComplete="off"
          error={errors.riderPhone}
        />
        {message && <Notice>{message}</Notice>}
        <Button type="submit" disabled={sending} aria-busy={sending}>
          {sending ? "Saving…" : rider ? `Replace ${who}` : "Save rider"}
        </Button>
        <Button type="button" variant="secondary" onClick={() => {
            setBackedOut(true);
            setEditing(false);
          }} disabled={sending}>
          {rider ? `Keep ${who}` : "Cancel"}
        </Button>
      </form>
    </PassBlock>
  );
}
