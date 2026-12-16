import { WarningIcon } from "@phosphor-icons/react/dist/ssr";
import type { ReactNode } from "react";

const tones = {
  wait: "bg-wait text-on-wait",
  stop: "bg-stop text-on-stop",
  /** For a notice that sits next to a verdict block of the same colour. */
  plain: "border-2 border-ink bg-paper text-ink",
};

/** An inline full-width bar for errors, offline and conflicts. No floating toasts. */
export function Notice({ tone = "wait", children }: { tone?: keyof typeof tones; children: ReactNode }) {
  return (
    <div role="alert" className={`flex items-start gap-3 rounded-control p-4 font-bold ${tones[tone]}`}>
      <WarningIcon aria-hidden="true" weight="fill" size={24} className="mt-0.5 shrink-0" />
      <div>{children}</div>
    </div>
  );
}
