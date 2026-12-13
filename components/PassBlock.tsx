import type { ReactNode } from "react";

/** One part of the pass. Sections are separated by dashed tear lines. */
export function PassBlock({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="border-t-2 border-dashed border-ink px-[20px] py-5 first:border-t-0">
      {title && <h2 className="mb-4 font-display text-lead tracking-wider uppercase">{title}</h2>}
      <div className="flex flex-col gap-4">{children}</div>
    </section>
  );
}
