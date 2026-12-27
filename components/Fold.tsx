"use client";

import { CaretDownIcon } from "@/components/icons/CaretDownIcon";
import { type ReactNode, useState } from "react";

/** Optional fields folded away. A native <details>, so it works without scripting. Opens itself to show an error. */
export function Fold({ summary, forceOpen, children }: { summary: string; forceOpen?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  // Once an error has opened the fold, keep it open, even after the error goes away while typing.
  if (forceOpen && !open) setOpen(true);
  return (
    <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)} className="group">
      <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 rounded-control border-2 border-dashed border-ink px-4 font-bold [&::-webkit-details-marker]:hidden">
        {summary}
        <CaretDownIcon aria-hidden="true" weight="bold" size={22} className="shrink-0 group-open:rotate-180" />
      </summary>
      <div className="mt-4 flex flex-col gap-4">{children}</div>
    </details>
  );
}
