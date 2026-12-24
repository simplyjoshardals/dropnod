"use client";

import { countGrowthClick } from "@/lib/client/growth";
import type { Status } from "@/shared/status";

/**
 * Under the customer's pass, for the customer who also sells. Not while the pass still awaits an answer: nothing
 * competes with "Yes". A new tab, so their pass and PIN stay open.
 */
export function GrowthPrompt({ status }: { status: Status }) {
  if (status === "AWAITING_BUYER") return null;
  return (
    <aside className="mt-6 px-[20px]">
      <p>You sell too?</p>
      <a href="/new/" target="_blank" rel="noopener" onClick={countGrowthClick} className="inline-block py-2 font-bold underline underline-offset-4">
        Make your own delivery pass, free <span className="inline-block font-normal text-ink-soft">(opens in a new tab)</span>
      </a>
    </aside>
  );
}
