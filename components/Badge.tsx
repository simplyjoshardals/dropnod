import type { ReactNode } from "react";
import { TONES, type Verdict } from "@/components/VerdictHeader";

const tones = { ...TONES, plain: "border-2 border-ink text-ink" };

/** A pass's state in a logbook row: always an icon and words, never colour alone. */
export function Badge({ tone, icon, children }: { tone: Verdict["tone"] | "plain"; icon: ReactNode; children: ReactNode }) {
  return (
    <span className={`inline-flex min-h-8 max-w-full items-center gap-2 rounded-control px-3 py-1 font-bold ${tones[tone]}`}>
      {icon}
      <span className="break-words">{children}</span>
    </span>
  );
}
