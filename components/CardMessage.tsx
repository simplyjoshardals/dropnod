import { CloudSlashIcon } from "@/components/icons/CloudSlashIcon";
import { HourglassIcon } from "@/components/icons/HourglassIcon";
import { ProhibitIcon } from "@/components/icons/ProhibitIcon";
import { WifiSlashIcon } from "@/components/icons/WifiSlashIcon";
import type { ReactNode } from "react";
import { Button } from "@/components/Button";
import type { FailureKind } from "@/lib/client/cardState";

const MESSAGES: Record<FailureKind, { title: string; body: string; icon: ReactNode; retry: boolean; stop: boolean }> = {
  unavailable: {
    title: "This link is not working",
    body: "It may have expired, or it was not copied fully. Ask the person who sent it to send it again.",
    icon: <ProhibitIcon aria-hidden="true" className="shrink-0" weight="fill" size={32} />,
    retry: false,
    stop: true,
  },
  offline: {
    title: "You are offline",
    body: "Check your phone’s internet, then try again. Your link is fine.",
    icon: <WifiSlashIcon aria-hidden="true" className="shrink-0" weight="bold" size={32} />,
    retry: true,
    stop: false,
  },
  timeout: {
    title: "This is taking too long",
    body: "Your connection may be weak. Try again. Your link is fine.",
    icon: <HourglassIcon aria-hidden="true" className="shrink-0" weight="bold" size={32} />,
    retry: true,
    stop: false,
  },
  "server-down": {
    title: "DropNod is not answering",
    body: "Nothing is wrong with your link. Try again in a minute.",
    icon: <CloudSlashIcon aria-hidden="true" className="shrink-0" weight="bold" size={32} />,
    retry: true,
    stop: false,
  },
  "rate-limited": {
    title: "Too many tries",
    body: "Wait a minute, then try again.",
    icon: <HourglassIcon aria-hidden="true" className="shrink-0" weight="bold" size={32} />,
    retry: true,
    stop: false,
  },
};

/** The screen for a link that did not load. Says what to do, never why a link was refused. */
export function CardMessage({ kind, onRetry }: { kind: FailureKind; onRetry: () => void }) {
  const m = MESSAGES[kind];
  return (
    <section
      role={m.stop ? undefined : "alert"}
      className={`rounded-pass border-2 border-ink p-5 ${m.stop ? "bg-stop text-on-stop" : "bg-wait text-on-wait"}`}
    >
      <div className="flex items-start gap-3">
        {m.icon}
        <h1 className="font-display text-window uppercase leading-none">{m.title}</h1>
      </div>
      <p className="mt-4 text-lead">{m.body}</p>
      {m.retry && (
        <div className="mt-5">
          <Button type="button" variant="primary" onClick={onRetry}>
            Try again
          </Button>
        </div>
      )}
    </section>
  );
}
