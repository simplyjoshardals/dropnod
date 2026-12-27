"use client";

import { CheckCircleIcon } from "@/components/icons/CheckCircleIcon";
import { TrashIcon } from "@/components/icons/TrashIcon";
import { WarningIcon } from "@/components/icons/WarningIcon";
import { XCircleIcon } from "@/components/icons/XCircleIcon";
import { type ReactNode, type SubmitEvent, useEffect, useRef, useState } from "react";
import { Button } from "@/components/Button";
import { Dialog } from "@/components/Dialog";
import { Field } from "@/components/Field";
import { Notice } from "@/components/Notice";
import { PassBlock } from "@/components/PassBlock";
import { firstName } from "@/lib/client/share";
import { ANSWER_MESSAGES } from "@/lib/client/vendorAnswer";
import type { VendorCloses } from "@/lib/client/vendorClose";
import type { VendorCard } from "@/shared/card";

/** What the closing blocks need from the screen. */
export interface CloseWiring {
  closes: VendorCloses;
  /** The pass was cancelled, or closed without the PIN. `next` is the card to show. */
  onClosed: (next: VendorCard) => void;
  /** The pass changed under the vendor and nothing was done. `next` is the card to show, with a notice. */
  onChanged: (next: VendorCard) => void;
  onReload: () => void;
}

/** The customer, and the rider when there is one: who sees what the vendor does. */
const whoSees = (card: VendorCard) => {
  const buyer = firstName(card.buyerName);
  return card.rider ? `${buyer} and ${firstName(card.rider.name)}` : buyer;
};

const warning = (children: ReactNode) => (
  <p className="flex items-start gap-2 font-bold">
    <WarningIcon aria-hidden="true" weight="fill" size={22} className="mt-0.5 shrink-0" />
    <span className="text-pretty">{children}</span>
  </p>
);

/**
 * The two ways to end an open pass by hand: “Mark as delivered” (the PIN was not used; a reason is asked for) and
 * “Cancel delivery”. Each asks first, in a dialog, since neither can be undone. When the PIN is locked the vendor is
 * the only one who can close the pass, so the page puts this block high up and makes “Mark as delivered” the solid
 * button. Nothing is saved until the dialog's own button is pressed.
 */
export function CloseBlock({ card, closes, onClosed, onChanged, onReload }: { card: VendorCard } & CloseWiring) {
  const [dialog, setDialog] = useState<"cancel" | "delivered" | null>(null);
  const locked = card.status === "CONFIRMED" && card.pinLocked;
  const close = () => setDialog(null);
  const changed = (next: VendorCard) => {
    setDialog(null);
    onChanged(next);
  };

  return (
    <PassBlock title="Finish without the PIN">
      <p className="text-pretty text-ink-soft">
        {locked
          ? "Mark it as delivered when you know it arrived, or cancel it."
          : "Use these if the rider can’t enter the customer’s PIN."}
      </p>
      <Button
        type="button"
        variant={locked ? "primary" : "secondary"}
        icon={<CheckCircleIcon aria-hidden="true" weight="bold" size={26} className="shrink-0" />}
        onClick={() => setDialog("delivered")}
      >
        Mark as delivered
      </Button>
      <Button
        type="button"
        variant="danger"
        icon={<XCircleIcon aria-hidden="true" weight="bold" size={26} className="shrink-0" />}
        onClick={() => setDialog("cancel")}
      >
        Cancel delivery
      </Button>
      {dialog === "cancel" && <CancelDialog card={card} closes={closes} onClose={close} onClosed={onClosed} onChanged={changed} onReload={onReload} />}
      {dialog === "delivered" && <DeliveredDialog card={card} closes={closes} onClose={close} onClosed={onClosed} onChanged={changed} onReload={onReload} />}
    </PassBlock>
  );
}

type DialogWiring = { card: VendorCard; closes: VendorCloses; onClose: () => void } & Omit<CloseWiring, "closes">;

function CancelDialog({ card, closes, onClose, onClosed, onChanged, onReload }: DialogWiring) {
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function confirm() {
    if (sending) return;
    setSending(true);
    setMessage(null);
    const outcome = await closes.cancel(card.version);
    setSending(false);
    switch (outcome.kind) {
      case "saved":
        onClosed(outcome.card);
        break;
      case "changed":
        onChanged(outcome.card);
        break;
      case "reload":
        onReload();
        break;
      case "invalid":
        setMessage(ANSWER_MESSAGES.serverDown);
        break;
      case "failed":
        setMessage(outcome.message);
    }
  }

  return (
    <Dialog title="Cancel this delivery?" busy={sending} onClose={onClose}>
      {warning("You cannot undo this.")}
      <p className="text-pretty">
        {whoSees(card)} will see that it is cancelled when they open their link. DropNod does not message them, so tell them yourself.
      </p>
      {message && <Notice>{message}</Notice>}
      <Button type="button" variant="danger" onClick={confirm} disabled={sending} aria-busy={sending}>
        {sending ? "Saving…" : "Yes, cancel delivery"}
      </Button>
      <Button type="button" variant="secondary" onClick={onClose} disabled={sending} data-autofocus>
        Keep delivery
      </Button>
    </Dialog>
  );
}

function DeliveredDialog({ card, closes, onClose, onClosed, onChanged, onReload }: DialogWiring) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [message, setMessage] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [focusTick, setFocusTick] = useState(0);
  const form = useRef<HTMLFormElement>(null);
  const buyer = firstName(card.buyerName);

  // After an error, go back to the box (the dialog opened with focus there, but a button may have it now).
  useEffect(() => {
    if (focusTick === 0) return;
    form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [focusTick]);

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending) return;
    setSending(true);
    setMessage(null);
    setError(undefined);
    const outcome = await closes.deliverNoPin(card.version, reason);
    setSending(false);
    switch (outcome.kind) {
      case "saved":
        onClosed(outcome.card);
        break;
      case "changed":
        onChanged(outcome.card);
        break;
      case "reload":
        onReload();
        break;
      case "invalid":
        if (outcome.fields.reason) setError(outcome.fields.reason);
        else setMessage(ANSWER_MESSAGES.serverDown);
        setFocusTick((tick) => tick + 1);
        break;
      case "failed":
        setMessage(outcome.message);
    }
  }

  return (
    <Dialog title="Mark as delivered?" busy={sending} onClose={onClose}>
      {warning("You cannot undo this.")}
      <p className="text-pretty">The customer’s PIN will not be used. This pass will say “Delivered without PIN”.</p>
      <form ref={form} onSubmit={submit} noValidate className="flex flex-col gap-4">
        <Field
          label="Why are you closing it without the PIN?"
          hint={`Only you see this. ${buyer} sees Delivered.`}
          value={reason}
          onChange={(event) => {
            setReason(event.target.value);
            setError(undefined);
            setMessage(null);
          }}
          error={error}
          autoComplete="off"
          data-autofocus
        />
        {message && <Notice>{message}</Notice>}
        <Button type="submit" disabled={sending} aria-busy={sending}>
          {sending ? "Saving…" : "Mark as delivered"}
        </Button>
        <Button type="button" variant="secondary" onClick={onClose} disabled={sending}>
          Go back
        </Button>
      </form>
    </Dialog>
  );
}

/**
 * “Delete pass”, last on the page, on every pass. It removes the pass and all three links for good, so it asks
 * first. On a pass that is still open the dialog says the customer and the rider will lose their links without being
 * told why, and points to Cancel, which they can see. `onDeleted` says the pass is gone.
 */
export function DeleteBlock({
  card,
  closes,
  open,
  onDeleted,
  onChanged,
  onReload,
}: { card: VendorCard; closes: VendorCloses; open: boolean; onDeleted: () => void; onChanged: (next: VendorCard) => void; onReload: () => void }) {
  const [asking, setAsking] = useState(false);
  return (
    <PassBlock title="Delete this pass">
      <p className="text-pretty text-ink-soft">
        {open
          ? "Removes this pass and its three links for good. To let the customer and rider see that it is off, cancel it first."
          : "Removes this pass and its three links for good."}
      </p>
      <Button
        type="button"
        variant="secondary"
        icon={<TrashIcon aria-hidden="true" weight="bold" size={26} className="shrink-0" />}
        onClick={() => setAsking(true)}
      >
        Delete pass
      </Button>
      {asking && (
        <DeleteDialog
          card={card}
          closes={closes}
          open={open}
          onClose={() => setAsking(false)}
          onDeleted={onDeleted}
          onChanged={(next) => {
            setAsking(false);
            onChanged(next);
          }}
          onReload={onReload}
        />
      )}
    </PassBlock>
  );
}

function DeleteDialog({
  card,
  closes,
  open,
  onClose,
  onDeleted,
  onChanged,
  onReload,
}: {
  card: VendorCard;
  closes: VendorCloses;
  open: boolean;
  onClose: () => void;
  onDeleted: () => void;
  onChanged: (next: VendorCard) => void;
  onReload: () => void;
}) {
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function confirm() {
    if (sending) return;
    setSending(true);
    setMessage(null);
    const outcome = await closes.remove(card.version);
    setSending(false);
    switch (outcome.kind) {
      case "deleted":
        onDeleted();
        break;
      case "changed":
        onChanged(outcome.card);
        break;
      case "reload":
        onReload();
        break;
      case "failed":
        setMessage(outcome.message);
    }
  }

  return (
    <Dialog title="Delete this pass?" busy={sending} onClose={onClose}>
      {warning(open ? "This pass is still open." : "You cannot undo this.")}
      <p className="text-pretty">
        {open
          ? `The pass and its three links are removed for good. ${whoSees(card)} will lose their links at once and will not be told why. To stop the delivery and let them see it, cancel it instead.`
          : "The pass and its three links are removed for good."}
      </p>
      {message && <Notice>{message}</Notice>}
      <Button type="button" variant="danger" onClick={confirm} disabled={sending} aria-busy={sending}>
        {sending ? "Deleting…" : "Yes, delete pass"}
      </Button>
      <Button type="button" variant="secondary" onClick={onClose} disabled={sending} data-autofocus>
        Keep pass
      </Button>
    </Dialog>
  );
}
