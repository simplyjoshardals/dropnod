"use client";

import { WarningIcon } from "@phosphor-icons/react/dist/ssr";
import { type InputHTMLAttributes, useId } from "react";

/** Label above, 56px input, error below with a warning icon. The label is never a placeholder. */
export function Field({
  label,
  hint,
  error,
  optional,
  ...input
}: { label: string; hint?: string; error?: string; optional?: boolean } & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(" ") || undefined;

  return (
    <div>
      <label htmlFor={id} className="block font-bold">
        {label}
        {optional && <span className="font-normal text-ink-soft"> (optional)</span>}
      </label>
      {hint && (
        <p id={hintId} className="text-ink-soft">
          {hint}
        </p>
      )}
      <input
        {...input}
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className="mt-1 block h-14 w-full rounded-control border-2 border-ink bg-ground px-4 text-base text-ink aria-invalid:border-stop"
      />
      {error && (
        <p id={errorId} className="mt-2 flex items-start gap-2 font-bold text-stop">
          <WarningIcon aria-hidden="true" weight="fill" size={22} className="mt-0.5 shrink-0" />
          {error}
        </p>
      )}
    </div>
  );
}
