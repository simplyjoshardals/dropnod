"use client";

import { WarningIcon } from "@phosphor-icons/react/dist/ssr";
import { useId } from "react";

export interface Choice {
  value: string;
  label: string;
  sub?: string;
}

/** Radio buttons drawn as large buttons. Real radios underneath, so keyboards and screen readers work. */
export function ChoiceButtons({
  legend,
  name,
  choices,
  value,
  onChange,
  error,
  minWidth = "7.5rem",
  display = false,
}: {
  legend: string;
  name: string;
  choices: Choice[];
  value: string | null;
  onChange: (value: string) => void;
  error?: string;
  /** Narrowest a button may get, in rem: with larger text the buttons stack instead of squeezing. */
  minWidth?: string;
  display?: boolean;
}) {
  const errorId = `${useId()}-error`;
  return (
    <fieldset aria-describedby={error ? errorId : undefined} className="m-0 min-w-0 border-0 p-0">
      <legend className="mb-1 font-bold">{legend}</legend>
      <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(auto-fit, minmax(min(${minWidth}, 100%), 1fr))` }}>
        {choices.map((c) => (
          <label
            key={c.value}
            className="flex min-h-14 cursor-pointer flex-col items-center justify-center rounded-control border-2 border-ink px-1 py-1 text-center has-checked:bg-ink has-checked:text-ground has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink"
          >
            <input
              type="radio"
              name={name}
              value={c.value}
              checked={value === c.value}
              onChange={() => onChange(c.value)}
              className="sr-only"
            />
            <span className={display ? "font-display text-[1.5rem] leading-tight uppercase" : "font-bold"}>{c.label}</span>
            {c.sub && <span className="text-sm">{c.sub}</span>}
          </label>
        ))}
      </div>
      {error && (
        <p id={errorId} className="mt-2 flex items-start gap-2 font-bold text-stop">
          <WarningIcon aria-hidden="true" weight="fill" size={22} className="mt-0.5 shrink-0" />
          {error}
        </p>
      )}
    </fieldset>
  );
}
