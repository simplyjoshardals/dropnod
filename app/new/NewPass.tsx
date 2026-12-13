"use client";

import { CheckCircleIcon, SecurityCameraIcon, TicketIcon } from "@phosphor-icons/react/dist/ssr";
import Link from "next/link";
import { type SubmitEvent, type SyntheticEvent, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Barrier } from "@/components/Barrier";
import { Button } from "@/components/Button";
import { ChoiceButtons } from "@/components/ChoiceButtons";
import { DateField } from "@/components/DateField";
import { Field } from "@/components/Field";
import { Fold } from "@/components/Fold";
import { Notice } from "@/components/Notice";
import { PassBlock } from "@/components/PassBlock";
import { createCard } from "@/lib/client/api";
import { checkForm, failureMessage, friendlyErrors, type FormErrors, type FormInput, pickRequestId, type RequestIdMemory } from "@/lib/client/newPass";
import { parseVendor, saveVendor, savePass, vendorSnapshot, type VendorDetails } from "@/lib/client/storage";
import type { VendorCard } from "@/shared/card";
import { caretAfterSpacing, spacePhoneAsTyped } from "@/shared/phone";
import {
  availableWindows, formatDateLong, formatDayMonth, formatWindowShort, lagosDate, lagosMidnight, midnightOfDate,
} from "@/shared/lagos";

type Day = "today" | "tomorrow" | "other";

const DAY_SECONDS = 86400;

/** Whole minutes since the epoch, or null on the server. Updates every 30 seconds so ended windows disappear. */
function useMinute(): number | null {
  return useSyncExternalStore(
    (notify) => {
      const timer = setInterval(notify, 30_000);
      return () => clearInterval(timer);
    },
    () => Math.floor(Date.now() / 60_000),
    () => null,
  );
}

const text = (data: FormData, key: string) => String(data.get(key) ?? "");

/** What is typed in the boxes right now. The time choice is added separately. */
function readBoxes(form: HTMLFormElement): Omit<FormInput, "windowStart"> {
  const data = new FormData(form);
  return {
    vendorName: text(data, "vendorName"),
    vendorPhone: text(data, "vendorPhone"),
    buyerName: text(data, "buyerName"),
    buyerPhone: text(data, "buyerPhone"),
    item: text(data, "item"),
    riderName: text(data, "riderName"),
    riderPhone: text(data, "riderPhone"),
    contactOptIn: data.get("contactOptIn") === "on",
  };
}

interface Created {
  card: VendorCard;
  links: { customer: string; rider: string; vendor: string };
  storageOk: boolean;
}

export function NewPass() {
  const minute = useMinute();
  const now = minute === null ? null : minute * 60;

  const storedRaw = useSyncExternalStore(
    () => () => {},
    () => vendorSnapshot(),
    () => null,
  );
  const [remembered, setRemembered] = useState<VendorDetails | null>(null);
  const defaults = remembered ?? parseVendor(storedRaw);

  const [day, setDay] = useState<Day | null>(null);
  const [otherDate, setOtherDate] = useState("");
  const [picked, setPicked] = useState<number | null>(null);
  // What the boxes hold right now, refreshed on every keystroke so errors follow what is typed.
  const [boxes, setBoxes] = useState<Omit<FormInput, "windowStart"> | null>(null);
  // Boxes the person has typed in or left. Their errors may show. After a send attempt, all errors show.
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [attempted, setAttempted] = useState(false);
  // Errors the server reported. A box's server error goes away as soon as it is edited.
  const [serverErrors, setServerErrors] = useState<FormErrors>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [created, setCreated] = useState<Created | null>(null);
  const [focusTick, setFocusTick] = useState(0);

  const formRef = useRef<HTMLFormElement>(null);
  const requestId = useRef<RequestIdMemory | null>(null);

  // After an error, move to the first box that needs fixing.
  useEffect(() => {
    if (focusTick === 0) return;
    const bad = formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"], fieldset[aria-describedby] input');
    bad?.focus();
    bad?.scrollIntoView({ block: "center" });
  }, [focusTick]);

  // Which day and which windows are on offer.
  const today = now === null ? null : lagosMidnight(now);
  const todayWindows = now === null || today === null ? [] : availableWindows(today, now);
  const activeDay: Day = day ?? (todayWindows.length > 0 || now === null ? "today" : "tomorrow");
  const dayMidnight =
    today === null ? null : activeDay === "today" ? today : activeDay === "tomorrow" ? today + DAY_SECONDS : midnightOfDate(otherDate);
  const windows = now === null || dayMidnight === null ? [] : availableWindows(dayMidnight, now);
  const selected = picked !== null && windows.includes(picked) ? picked : null;

  const live = useMemo<FormErrors>(() => {
    if (boxes === null || now === null) return {};
    const check = checkForm({ ...boxes, windowStart: selected }, now);
    return check.ok ? {} : check.errors;
  }, [boxes, selected, now]);

  const errors: FormErrors = {};
  for (const key of new Set([...Object.keys(live), ...Object.keys(serverErrors)])) {
    const message = serverErrors[key] ?? (touched[key] || attempted ? live[key] : undefined);
    if (message) errors[key] = message;
  }
  const hasErrors = Object.keys(errors).length > 0;

  /** Runs on every keystroke and every time a box is left. */
  function refresh(event: SyntheticEvent<HTMLFormElement>, left: boolean) {
    const target = event.target as HTMLInputElement;
    if (!left && target.type === "tel") {
      // Space the number as it is typed (0803 123 4567), keeping the cursor where the person is typing.
      const before = target.value;
      const after = spacePhoneAsTyped(before);
      if (after !== before) {
        const caret = caretAfterSpacing(before, target.selectionStart ?? before.length, after);
        target.value = after;
        target.setSelectionRange(caret, caret);
      }
    }
    setBoxes(readBoxes(event.currentTarget));
    setNotice(null);
    if (!target.name) return;
    // A box's error first shows when the person leaves it (not mid-word), then follows every keystroke.
    if (left) setTouched((t) => (t[target.name] ? t : { ...t, [target.name]: true }));
    setServerErrors((e) => {
      if (!(target.name in e)) return e;
      const rest = { ...e };
      delete rest[target.name];
      return rest;
    });
  }

  async function onSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending || now === null) return;
    const input: FormInput = { ...readBoxes(event.currentTarget), windowStart: selected };
    setBoxes(readBoxes(event.currentTarget));
    setAttempted(true);

    const check = checkForm(input, Math.floor(Date.now() / 1000));
    if (!check.ok) {
      setFocusTick((t) => t + 1);
      return;
    }

    setServerErrors({});
    setNotice(null);
    requestId.current = pickRequestId(requestId.current, check.body);
    setSending(true);
    const result = await createCard({ requestId: requestId.current.id, ...check.body });
    setSending(false);

    if (result.kind === "ok") {
      const card = result.data;
      const savedVendor = saveVendor({ name: input.vendorName.trim(), phone: input.vendorPhone.trim() });
      const savedPass = savePass({
        vendorLink: card.links.vendor,
        buyerName: card.buyerName,
        item: card.item,
        windowStart: card.windowStart,
        createdAt: Math.floor(Date.now() / 1000),
      });
      const origin = window.location.origin;
      setCreated({
        card,
        links: {
          customer: origin + card.links.customer,
          rider: origin + card.links.rider,
          vendor: origin + card.links.vendor,
        },
        storageOk: savedVendor && savedPass,
      });
      requestId.current = null;
      window.scrollTo(0, 0);
      return;
    }

    if (result.kind === "error" && result.error.fields) {
      const { _: general, ...fields } = result.error.fields;
      setServerErrors(friendlyErrors(fields));
      setNotice(general ?? failureMessage(result));
      setFocusTick((t) => t + 1);
      return;
    }
    setNotice(failureMessage(result));
  }

  function another() {
    setRemembered(parseVendor(vendorSnapshot()));
    setCreated(null);
    setBoxes(null);
    setTouched({});
    setAttempted(false);
    setServerErrors({});
    setNotice(null);
    setPicked(null);
    window.scrollTo(0, 0);
  }

  return (
    <main className="mx-auto w-full max-w-[440px] px-[20px] pt-6 pb-12">
      <p className="flex items-center gap-2 font-bold">
        <SecurityCameraIcon aria-hidden="true" weight="fill" size={22} />
        <Link href="/">DropNod</Link>
      </p>

      <h1 className="mt-4 font-display text-window leading-none uppercase">
        {created ? "Pass created" : "Fill the visitor’s pass"}
      </h1>
      <Barrier state="down" className="-mr-[20px] mt-3 w-[calc(100%+20px)]" />

      {created ? (
        <CreatedView created={created} onAnother={another} />
      ) : (
        <form ref={formRef} onSubmit={onSubmit} onChange={(e) => refresh(e, false)} onBlur={(e) => refresh(e, true)} noValidate className="mt-2 rounded-pass border-2 border-ink bg-paper">
          <fieldset disabled={sending} className="m-0 min-w-0 border-0 p-0">
            <PassBlock title="You">
              <Field
                key={`name-${defaults?.name ?? ""}`}
                label="Your business name"
                name="vendorName"
                autoComplete="organization"
                defaultValue={defaults?.name}
                error={errors.vendorName}
              />
              <Field
                key={`phone-${defaults?.phone ?? ""}`}
                label="Your WhatsApp number"
                hint="Your customer can reach you on it."
                name="vendorPhone"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                defaultValue={defaults?.phone}
                error={errors.vendorPhone}
              />
            </PassBlock>

            <PassBlock title="The customer">
              <Field label="Customer’s name" name="buyerName" autoComplete="off" error={errors.buyerName} />
              <Field
                label="What are you sending?"
                hint="Example: Ankara dress"
                name="item"
                autoComplete="off"
                error={errors.item}
              />
              <Fold summary="Add customer’s number" forceOpen={Boolean(errors.buyerPhone)}>
                <Field
                  label="Customer’s number"
                  optional
                  hint="Lets the rider call them."
                  name="buyerPhone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="off"
                  error={errors.buyerPhone}
                />
              </Fold>
            </PassBlock>

            <PassBlock title="When">
              {now === null || today === null ? (
                <div className="min-h-40" aria-hidden="true" />
              ) : (
                <>
                  <ChoiceButtons
                    legend="Which day?"
                    name="day"
                    minWidth="5rem"
                    value={activeDay}
                    onChange={(v) => setDay(v as Day)}
                    choices={[
                      { value: "today", label: "Today", sub: formatDayMonth(today) },
                      { value: "tomorrow", label: "Tomorrow", sub: formatDayMonth(today + DAY_SECONDS) },
                      { value: "other", label: "Other day" },
                    ]}
                  />
                  {activeDay === "other" && (
                    <DateField
                      label="Pick a date"
                      name="otherDate"
                      shown={dayMidnight === null ? null : formatDateLong(dayMidnight)}
                      min={lagosDate(now)}
                      max={lagosDate(now + 14 * DAY_SECONDS)}
                      value={otherDate}
                      onChange={setOtherDate}
                    />
                  )}
                  {windows.length > 0 ? (
                    <ChoiceButtons
                      legend="Which time?"
                      name="window"
                      display
                      value={selected === null ? null : String(selected)}
                      onChange={(v) => setPicked(Number(v))}
                      choices={windows.map((w) => ({ value: String(w), label: formatWindowShort(w) }))}
                      error={errors.windowStart}
                    />
                  ) : (
                    <p className="font-bold">
                      {activeDay === "other" && dayMidnight === null
                        ? "Pick a date to see the times."
                        : "No times left on this day. Pick another day."}
                    </p>
                  )}
                </>
              )}
            </PassBlock>

            <PassBlock>
              <Fold summary="Add the rider (optional)" forceOpen={Boolean(errors.riderName || errors.riderPhone)}>
                <p className="text-ink-soft">You can also add or change the rider later.</p>
                <Field label="Rider’s name" optional name="riderName" autoComplete="off" error={errors.riderName} />
                <Field
                  label="Rider’s number"
                  optional
                  name="riderPhone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="off"
                  error={errors.riderPhone}
                />
              </Fold>
            </PassBlock>

            <PassBlock>
              <label className="flex cursor-pointer items-start gap-3">
                <input type="checkbox" name="contactOptIn" className="tick mt-1" />
                <span>
                  DropNod may message me on WhatsApp about new features. My number is saved for this only if I tick
                  this box.
                </span>
              </label>
              {(notice || (attempted && hasErrors)) && (
                <Notice>{notice ?? "Some details need fixing. Check the boxes marked above."}</Notice>
              )}
              <Button type="submit" disabled={sending || now === null} icon={<TicketIcon aria-hidden="true" weight="bold" size={24} />}>
                {sending ? "Sending…" : "Create pass"}
              </Button>
            </PassBlock>
          </fieldset>
        </form>
      )}
    </main>
  );
}

function CreatedView({ created, onAnother }: { created: Created; onAnother: () => void }) {
  const rows: [string, string, string][] = [
    ["customer", "Customer’s link", created.links.customer],
    ["rider", "Rider’s link", created.links.rider],
    ["vendor", "Your private link. Keep it safe.", created.links.vendor],
  ];
  return (
    <div className="mt-2 space-y-5">
      <div className="flex items-center gap-3 rounded-pass bg-go p-4 font-bold text-on-go">
        <CheckCircleIcon aria-hidden="true" weight="fill" size={32} className="shrink-0" />
        Your pass for {created.card.buyerName} is ready.
      </div>
      <p>Send the customer’s link to your customer and the rider’s link to your rider. Share buttons are coming next, so copy the links for now.</p>
      {!created.storageOk && (
        <Notice>This browser does not let us save on this device. Copy your private link now. It is the only way back to this pass.</Notice>
      )}
      <div className="space-y-4">
        {rows.map(([key, label, url]) => (
          <label key={key} className="block">
            <span className="block font-bold">{label}</span>
            <input
              readOnly
              value={url}
              onFocus={(e) => e.currentTarget.select()}
              className="mt-1 block h-14 w-full rounded-control border-2 border-ink bg-paper px-4 text-base"
            />
          </label>
        ))}
      </div>
      <Button variant="secondary" onClick={onAnother}>
        Create another pass
      </Button>
    </div>
  );
}
