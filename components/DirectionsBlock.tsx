"use client";

import { CheckIcon } from "@/components/icons/CheckIcon";
import { MapPinIcon } from "@/components/icons/MapPinIcon";
import { type SubmitEvent, useEffect, useRef, useState } from "react";
import { Button } from "@/components/Button";
import { Field } from "@/components/Field";
import { Fold } from "@/components/Fold";
import { Notice } from "@/components/Notice";
import { PassBlock } from "@/components/PassBlock";
import { DETAILS_MESSAGES, type Directions, type SaveOutcome } from "@/lib/client/details";
import { formatDistance, type LocationReading, readLocation } from "@/lib/client/location";
import type { CustomerCard } from "@/shared/card";

const TEXT_FIELDS = ["landmark", "gateCode", "instruction"] as const;
type TextField = (typeof TEXT_FIELDS)[number];
type Errors = Partial<Record<TextField, string>>;

export const EMPTY_MESSAGE = "Type a landmark or add your location first.";
export const NOT_CLEARABLE_MESSAGE = "You can change this, but not leave it empty.";
export const NOTHING_NEW_MESSAGE = "Nothing new to save. Your directions are unchanged.";

type Location = { kind: "idle" } | { kind: "locating" } | LocationReading;

/** The id the pass scrolls to from its "Next" button. */
export const DIRECTIONS_ID = "directions";

export const hasDirections = (card: CustomerCard) =>
  Boolean(card.landmark || card.gateCode || card.instruction) || card.lat != null;

const formValues = (card: CustomerCard) => ({
  landmark: card.landmark ?? "",
  gateCode: card.gateCode ?? "",
  instruction: card.instruction ?? "",
});

/** What to say when no position came back. A refusal is not an error: the landmark box does the job. */
function noLocationText(kind: LocationReading["kind"]): string {
  if (kind === "denied" || kind === "unsupported") return "Location is off. Type the landmark instead. To add your location, allow it in your browser, or open this page in Chrome or Safari.";
  return "We could not find you. Type the landmark instead, or try again.";
}

/**
 * "Where should the rider stop?": an optional second save after the yes. Saved details show as a short
 * summary with "Change". `save` makes the call; `locate` reads the phone's position.
 */
export function DirectionsBlock({
  card,
  save,
  onCard,
  onReload,
  locate = readLocation,
}: {
  card: CustomerCard;
  save: (directions: Directions) => Promise<SaveOutcome>;
  onCard: (card: CustomerCard) => void;
  onReload: () => void;
  locate?: () => Promise<LocationReading>;
}) {
  const [editing, setEditing] = useState(() => !hasDirections(card));
  const [values, setValues] = useState(() => formValues(card));
  const [location, setLocation] = useState<Location>({ kind: "idle" });
  /** A weak position is only sent once the customer says to use it. */
  const [useWeak, setUseWeak] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [message, setMessage] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const [reopened, setReopened] = useState(false);
  const [focusTick, setFocusTick] = useState(0);
  const summary = useRef<HTMLDivElement>(null);
  const form = useRef<HTMLFormElement>(null);

  // After an error, move to the first box that needs fixing (as on /new).
  useEffect(() => {
    if (focusTick === 0) return;
    const bad = form.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    bad?.focus();
    bad?.scrollIntoView?.({ block: "center" });
  }, [focusTick]);

  function showErrors(found: Errors) {
    setErrors(found);
    setFocusTick((tick) => tick + 1);
  }

  // The Save button disappears with the form, so move focus to what replaces it.
  useEffect(() => {
    if (justSaved) summary.current?.focus();
  }, [justSaved]);

  const pin =
    location.kind === "good" || (location.kind === "weak" && useWeak) ? { lat: location.lat, lng: location.lng } : null;

  function type(field: TextField, value: string) {
    setValues((v) => ({ ...v, [field]: value }));
    setErrors((e) => ({ ...e, [field]: undefined }));
    setMessage(null);
  }

  async function findMe() {
    setLocation({ kind: "locating" });
    setUseWeak(false);
    setErrors((e) => ({ ...e, landmark: undefined }));
    setMessage(null);
    setLocation(await locate());
  }

  function change() {
    setValues(formValues(card));
    setLocation({ kind: "idle" });
    setErrors({});
    setMessage(null);
    setJustSaved(false);
    setReopened(true);
    setEditing(true);
  }

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending) return;
    // An empty box keeps what is saved, so say so instead of seeming to clear it.
    const cleared = TEXT_FIELDS.filter((field) => card[field] && !values[field].trim());
    if (cleared.length > 0) {
      showErrors(Object.fromEntries(cleared.map((field) => [field, NOT_CLEARABLE_MESSAGE])));
      return;
    }
    setSending(true);
    setMessage(null);
    setErrors({});
    const outcome = await save({ ...values, pin });
    setSending(false);
    switch (outcome.kind) {
      case "saved":
        setEditing(false);
        setJustSaved(true);
        onCard(outcome.card);
        break;
      case "changed":
        setMessage(DETAILS_MESSAGES.changed);
        onCard(outcome.card);
        break;
      case "invalid":
        showErrors(outcome.fields);
        break;
      case "empty":
        // With something already saved (say, only a location), asking for a landmark would be wrong.
        if (hasDirections(card)) setMessage(NOTHING_NEW_MESSAGE);
        else showErrors({ landmark: EMPTY_MESSAGE });
        break;
      case "failed":
        setMessage(outcome.message);
        break;
      case "reload":
        onReload();
    }
  }

  // Always in the page, so screen readers hear it when the words arrive.
  const announcement = (
    <p role="status" className={justSaved ? "flex items-center gap-2 font-bold" : "sr-only"}>
      {justSaved && <CheckIcon aria-hidden="true" weight="bold" size={22} className="shrink-0" />}
      {justSaved ? "Saved. Your rider will see this." : ""}
    </p>
  );

  if (!editing) {
    return (
      <PassBlock id={DIRECTIONS_ID} title="Where your rider will stop">
        {announcement}
        <div ref={summary} tabIndex={-1} className="flex flex-col gap-2 break-words">
          {card.landmark && <p className="text-lead">{card.landmark}</p>}
          {card.gateCode && (
            <p>
              Gate code: <strong>{card.gateCode}</strong>
            </p>
          )}
          {card.instruction && <p>{card.instruction}</p>}
          {card.lat != null && (
            <p className="flex items-center gap-2">
              <MapPinIcon aria-hidden="true" weight="fill" size={22} className="shrink-0" />
              Location added
            </p>
          )}
        </div>
        <Button variant="secondary" onClick={change}>
          Change directions
        </Button>
      </PassBlock>
    );
  }

  const locationButton = (label: string) => (
    <Button
      type="button"
      variant="secondary"
      icon={<MapPinIcon aria-hidden="true" weight="bold" size={26} className="shrink-0" />}
      onClick={findMe}
      disabled={location.kind === "locating" || sending}
      aria-busy={location.kind === "locating"}
    >
      {location.kind === "locating" ? "Finding you…" : label}
    </Button>
  );

  return (
    <PassBlock id={DIRECTIONS_ID} title="Where should the rider stop?">
      {announcement}
      <form ref={form} onSubmit={submit} noValidate className="flex flex-col gap-4">
        <Field
          label="Nearest landmark"
          hint="Example: Blue gate after the second speed bump"
          name="landmark"
          autoComplete="off"
          autoCapitalize="sentences"
          autoFocus={reopened}
          value={values.landmark}
          onChange={(e) => type("landmark", e.target.value)}
          error={errors.landmark}
        />
        <Fold summary="Is there a gate or security?" forceOpen={Boolean(card.gateCode || errors.gateCode)}>
          <Field
            label="Gate code"
            optional
            name="gateCode"
            autoComplete="off"
            autoCapitalize="characters"
            value={values.gateCode}
            onChange={(e) => type("gateCode", e.target.value)}
            error={errors.gateCode}
          />
        </Fold>
        <Field
          label="Note for the rider"
          hint="Example: Leave with my neighbour"
          optional
          name="instruction"
          autoComplete="off"
          autoCapitalize="sentences"
          value={values.instruction}
          onChange={(e) => type("instruction", e.target.value)}
          error={errors.instruction}
        />

        <div className="flex flex-col gap-3">
          {location.kind === "good" ? (
            <>
              <p role="status" className="flex items-center gap-2 font-bold">
                <CheckIcon aria-hidden="true" weight="bold" size={22} className="shrink-0" />
                Location ready. Save to send it.
              </p>
              <Button type="button" variant="secondary" onClick={() => setLocation({ kind: "idle" })}>
                Remove location
              </Button>
            </>
          ) : location.kind === "weak" ? (
            <>
              <Notice>
                This location is rough (about {formatDistance(location.accuracyM)}).{" "}
                {useWeak ? "It will be sent when you save." : "It is not added yet."}
              </Notice>
              {useWeak ? (
                <Button type="button" variant="secondary" onClick={() => setLocation({ kind: "idle" })}>
                  Remove location
                </Button>
              ) : (
                <>
                  <Button type="button" variant="secondary" onClick={() => setUseWeak(true)}>
                    Use it anyway
                  </Button>
                  {locationButton("Try again")}
                </>
              )}
            </>
          ) : location.kind === "too-rough" ? (
            <>
              <Notice>
                We can only tell roughly where you are
                {Number.isFinite(location.accuracyM) ? ` (about ${formatDistance(location.accuracyM)})` : ""}, so it cannot be added. Type
                the landmark instead.
              </Notice>
              {locationButton("Try again")}
            </>
          ) : (
            <>
              {locationButton(card.lat != null ? "Update my location" : "Add my location")}
              <p role="status" className="empty:hidden">
                {location.kind === "idle" || location.kind === "locating" ? "" : noLocationText(location.kind)}
              </p>
            </>
          )}
          <p className="text-ink-soft">
            Your seller and rider will see these directions.{" "}
            <a href="/privacy/" target="_blank" rel="noopener" className="inline-block py-3 font-bold underline underline-offset-4">
              Privacy (opens in a new tab)
            </a>
          </p>
        </div>

        {message && <Notice>{message}</Notice>}
        <Button type="submit" disabled={sending || location.kind === "locating"} aria-busy={sending}>
          {sending ? "Saving…" : "Save directions"}
        </Button>
        {hasDirections(card) && (
          <Button type="button" variant="secondary" onClick={() => setEditing(false)} disabled={sending}>
            Keep as it was
          </Button>
        )}
      </form>
    </PassBlock>
  );
}
