"use client";

import { CalendarBlankIcon } from "@/components/icons/CalendarBlankIcon";
import { WarningIcon } from "@/components/icons/WarningIcon";
import { useId, type MouseEvent } from "react";

/**
 * Phones open their calendar when the box is tapped. Desktop browsers only do that from the small
 * calendar icon inside their own date box, which is invisible here, so ask for the calendar directly.
 * Older browsers without `showPicker` simply keep their normal behaviour.
 */
function openPicker(e: MouseEvent<HTMLInputElement>) {
  try {
    e.currentTarget.showPicker();
  } catch {
    // Not allowed right now (or not supported): the browser's own handling applies.
  }
}

/**
 * A date box that looks and reads the same on every phone. The phone's own date control is kept for
 * picking (it is invisible and covers the whole box, so a tap opens the phone's calendar), but what
 * is shown is our own text, e.g. "Wed 30 Dec 2026". Phones otherwise write the date in their own
 * order (12/31/2026 on one, 31 Dec 2026 on another) and centre it differently.
 */
export function DateField({
  label,
  shown,
  value,
  onChange,
  min,
  max,
  name,
  error,
}: {
  label: string;
  /** The date as written for the person, or null when none is chosen. */
  shown: string | null;
  value: string;
  onChange: (value: string) => void;
  min: string;
  max: string;
  name: string;
  error?: string;
}) {
  const id = useId();
  const errorId = `${id}-error`;
  return (
    <div>
      <label htmlFor={id} className="block font-bold">
        {label}
      </label>
      <div className="relative mt-1 flex h-14 w-full items-center justify-between gap-3 rounded-control border-2 border-ink bg-ground px-4 text-base has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ink">
        <span className={shown ? "text-ink" : "text-ink-soft"}>{shown ?? "Choose a date"}</span>
        <CalendarBlankIcon aria-hidden="true" weight="bold" size={24} className="shrink-0" />
        <input
          id={id}
          name={name}
          type="date"
          min={min}
          max={max}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onClick={openPicker}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          className="absolute inset-0 size-full cursor-pointer opacity-0"
        />
      </div>
      {error && (
        <p id={errorId} className="mt-2 flex items-start gap-2 font-bold text-stop">
          <WarningIcon aria-hidden="true" weight="fill" size={22} className="mt-0.5 shrink-0" />
          {error}
        </p>
      )}
    </div>
  );
}
