"use client";

import { CheckIcon } from "@/components/icons/CheckIcon";
import { CopyIcon } from "@/components/icons/CopyIcon";
import { useEffect, useRef, useState } from "react";

type State = "idle" | "copied" | "manual";

/**
 * Copies a link. If the browser refuses (some in-app browsers do), it selects the link in its box
 * instead and says so, so the person can copy by hand. `inputId` is the readonly box holding the link.
 */
export function CopyButton({ text, inputId, label }: { text: string; inputId: string; label: string }) {
  const [state, setState] = useState<State>("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  async function copy() {
    let done = false;
    try {
      await navigator.clipboard.writeText(text);
      done = true;
    } catch {
      done = false;
    }
    if (!done) {
      const box = document.getElementById(inputId) as HTMLInputElement | null;
      box?.focus();
      box?.select();
    }
    setState(done ? "copied" : "manual");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setState("idle"), 3000);
  }

  return (
    <button
      type="button"
      onClick={copy}
      aria-label={`Copy ${label}`}
      className="flex min-h-14 min-w-[8.5rem] shrink-0 items-center justify-center gap-2 rounded-control border-2 border-ink px-4 font-bold"
    >
      {state === "copied" ? <CheckIcon aria-hidden="true" weight="bold" size={22} className="shrink-0" /> : <CopyIcon aria-hidden="true" weight="bold" size={22} className="shrink-0" />}
      <span aria-live="polite">{state === "copied" ? "Copied" : state === "manual" ? "Press copy" : "Copy"}</span>
    </button>
  );
}
