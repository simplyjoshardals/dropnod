"use client";

import { useEffect, useRef } from "react";

/** What the vendor's page shows once the pass is deleted. Not an error: they chose it, so it does not say “not working”. */
export function PassDeleted() {
  const heading = useRef<HTMLHeadingElement>(null);

  // The buttons that were pressed are gone, so move focus to what replaces them.
  useEffect(() => {
    heading.current?.focus();
  }, []);

  return (
    <section className="rounded-pass border-2 border-ink bg-ground p-5">
      <h1 ref={heading} tabIndex={-1} className="break-words font-display text-[length:min(2.25rem,15vw)] uppercase leading-[0.95]">
        Pass deleted
      </h1>
      <p className="mt-3 text-pretty text-lead">The three links for this pass no longer work.</p>
    </section>
  );
}
