"use client";

import { HourglassIcon } from "@/components/icons/HourglassIcon";
import { useState, useSyncExternalStore } from "react";
import { Field } from "@/components/Field";
import { readDraftName, saveDraftName } from "@/lib/client/draftName";
import { firstName } from "@/lib/client/share";

const SAMPLE = "Tunde";
const never = () => () => {};

/**
 * The landing page's example pass, which prints the name as it is typed.
 * The server draws it for the sample name, so it reads without JavaScript. The box appears only once
 * scripts run, in space kept for it, so nothing moves. It is not in a form: Enter must not send a name anywhere.
 */
export function PassPreview() {
  const ready = useSyncExternalStore(never, () => true, () => false);
  const saved = useSyncExternalStore(never, readDraftName, () => "");
  const [typed, setTyped] = useState<string | null>(null);
  const value = typed ?? saved;
  const name = firstName(value) || SAMPLE;

  return (
    <div className="flex flex-col gap-3">
      <div className={ready ? "" : "invisible noscript:hidden"}>
        <Field
          label="Try it: your customer’s name"
          placeholder={SAMPLE}
          value={value}
          onChange={(event) => {
            setTyped(event.target.value);
            saveDraftName(event.target.value);
          }}
          maxLength={60}
          autoComplete="off"
          autoCapitalize="words"
          enterKeyHint="done"
          // No form to submit, so the keyboard's "done" key has to close the keyboard itself.
          onKeyDown={(event) => {
            if (event.key === "Enter") event.currentTarget.blur();
          }}
        />
      </div>

      <section aria-label="Example delivery pass" className="rounded-pass border-2 border-ink bg-paper">
        <div className="px-[20px] py-3">
          <p className="flex justify-between gap-3 text-ink-soft">
            <span>Delivery pass</span>
            <span className="font-bold">Example</span>
          </p>
          {/* One line each, cut short if long, so a long name never pushes the button down. */}
          <p className="truncate font-display text-window uppercase leading-tight">For {name}</p>
          <p>Sneakers · Today, 2PM to 4PM</p>
        </div>
        <p className="flex items-center gap-2 rounded-b-[8px] border-t-2 border-dashed border-ink bg-wait px-[20px] py-3 font-bold text-on-wait">
          <HourglassIcon aria-hidden="true" weight="fill" size={20} className="shrink-0" />
          {/* The name takes whatever room the line has left, and only then is cut short. */}
          <span className="min-w-0 flex-1">
            Waiting for <span className="inline-block max-w-[max(4em,calc(100%-8.25em))] truncate align-bottom">{name}</span>’s yes
          </span>
        </p>
      </section>
    </div>
  );
}
