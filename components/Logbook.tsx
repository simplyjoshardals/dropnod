"use client";

import { ClockClockwiseIcon } from "@/components/icons/ClockClockwiseIcon";
import { ClockIcon } from "@/components/icons/ClockIcon";
import { CloudSlashIcon } from "@/components/icons/CloudSlashIcon";
import { HourglassIcon } from "@/components/icons/HourglassIcon";
import { HouseLineIcon } from "@/components/icons/HouseLineIcon";
import { PasswordIcon } from "@/components/icons/PasswordIcon";
import { SealCheckIcon } from "@/components/icons/SealCheckIcon";
import { WarningIcon } from "@/components/icons/WarningIcon";
import { XCircleIcon } from "@/components/icons/XCircleIcon";
import Link from "next/link";
import { useLayoutEffect } from "react";
import { Badge } from "@/components/Badge";
import { Button, buttonClasses } from "@/components/Button";
import { Notice } from "@/components/Notice";
import { StaleBar } from "@/components/StaleBar";
import { vendorVerdict } from "@/components/VendorPass";
import type { CheckFailure, LogbookRow } from "@/lib/client/logbook";
import { firstName } from "@/lib/client/share";
import { rememberScroll, useLogbook } from "@/lib/client/useLogbook";
import type { VendorCard } from "@/shared/card";
import { formatDay, formatWindow } from "@/shared/lagos";

/** One notice for the whole list, for the first of these that any row hit. */
const FAILURES: [CheckFailure, string][] = [
  ["offline", "Network is poor."],
  ["timeout", "This is taking too long."],
  ["rate-limited", "Too many tries. Wait a minute."],
  ["server-down", "Something went wrong on our side."],
];

const iconProps = { "aria-hidden": true, weight: "fill", size: 20, className: "shrink-0" } as const;

function badgeIcon(card: VendorCard) {
  if (card.status === "RESCHEDULE_REQUESTED") return <ClockClockwiseIcon {...iconProps} />;
  if (card.status === "CANCELLED") return <XCircleIcon {...iconProps} />;
  if (card.status === "DELIVERED")
    return card.delivered?.via === "NO_PIN" ? <WarningIcon {...iconProps} /> : <SealCheckIcon {...iconProps} />;
  if (card.status === "CONFIRMED" && card.pinLocked) return <PasswordIcon {...iconProps} />;
  if (card.serverNow >= card.windowEnd) return <ClockIcon {...iconProps} />;
  return card.status === "CONFIRMED" ? <HouseLineIcon {...iconProps} /> : <HourglassIcon {...iconProps} />;
}

function RowBadge({ row }: { row: LogbookRow }) {
  if (row.kind === "unchecked") {
    return (
      <Badge tone="plain" icon={<CloudSlashIcon aria-hidden="true" weight="bold" size={20} className="shrink-0" />}>
        Couldn’t check
      </Badge>
    );
  }
  const { word, tone } = vendorVerdict(row.card); // the same words and colour as the pass itself
  return (
    <Badge tone={tone} icon={badgeIcon(row.card)}>
      {word}
    </Badge>
  );
}

function Row({ row, now }: { row: LogbookRow; now: number }) {
  const start = row.kind === "checked" ? row.card.windowStart : row.pass.windowStart;
  const day = formatDay(start, now);
  const { buyerName, item } = row.kind === "checked" ? row.card : row.pass;
  return (
    <li className="border-t-2 border-ink first:border-t-0">
      <a
        href={row.pass.vendorLink}
        onClick={rememberScroll}
        // The focus ring sits inside the row, so it does not cover the neighbours or the pass border.
        className="flex flex-col items-start rounded-control px-4 py-3 focus-visible:-outline-offset-[6px]!"
      >
        <span className="font-bold text-ink-soft">{day.charAt(0).toUpperCase() + day.slice(1)}</span>
        <span className="font-display text-window leading-none">{formatWindow(start)}</span>
        <span className="mt-2 max-w-full break-words">
          <span className="text-lead font-bold">{firstName(buyerName)}</span> <span className="text-ink-soft">{item}</span>
        </span>
        <span className="mt-2 max-w-full">
          <RowBadge row={row} />
        </span>
      </a>
    </li>
  );
}

const createLink = (
  <Link href="/new" className={buttonClasses("primary", "text-center")}>
    Create a pass
  </Link>
);

/** `/v/` with no link: today's and upcoming passes saved on this device. */
export function Logbook() {
  const { view, returnTo, slow, checking, checkAgain } = useLogbook();

  // Before paint, so the list does not flash at the top first.
  useLayoutEffect(() => {
    if (returnTo !== null) window.scrollTo(0, returnTo);
  }, [returnTo]);
  const rows = view?.kind === "loaded" ? view.rows : [];
  const reasons = new Set(rows.flatMap((row) => (row.kind === "unchecked" ? [row.reason] : [])));
  const failure = FAILURES.find(([reason]) => reasons.has(reason))?.[1];

  return (
    <section aria-busy={!view}>
      <h1 className="mb-4 font-display text-window uppercase leading-none">Your deliveries</h1>

      {!view && (
        <>
          <div aria-hidden="true" className="rounded-pass border-2 border-ink">
            {[0, 1, 2].map((n) => (
              <div key={n} className="flex flex-col border-t-2 border-ink px-4 py-3 first:border-t-0">
                <div className="h-6 w-1/4 rounded-control bg-ink/10" />
                <div className="mt-1 h-[1.625rem] w-1/2 rounded-control bg-ink/10" />
                <div className="mt-2 h-7 w-2/3 rounded-control bg-ink/10" />
                <div className="mt-2 h-8 w-1/3 rounded-control bg-ink/10" />
              </div>
            ))}
          </div>
          <p role="status" className="mt-4 min-h-6 text-ink-soft">
            {slow ? "Still loading. Your connection may be slow." : ""}
          </p>
        </>
      )}

      {view?.kind === "blocked" && (
        <div className="flex flex-col gap-4">
          <Notice>
            This browser will not let DropNod read your saved passes. Open DropNod in Chrome or Safari, or use the private link you saved
            for a delivery.
          </Notice>
        </div>
      )}

      {view?.kind === "loaded" && (
        <>
          <p role="status" className="sr-only">
            {rows.length === 1 ? "1 delivery listed." : `${rows.length} deliveries listed.`}
          </p>

          {view.removed > 0 && (
            <p className="mb-4 rounded-control border-2 border-ink bg-paper p-4">
              {view.removed === 1
                ? "1 pass was taken off this list because its links no longer work."
                : `${view.removed} passes were taken off this list because their links no longer work.`}
            </p>
          )}

          {view.stale && <StaleBar checking={checking} onCheck={checkAgain} />}
          {!view.stale && failure && (
            <div className="mb-4 flex flex-col gap-3">
              <Notice tone="plain">{failure} Passes marked “Couldn’t check” show saved times, which may be old.</Notice>
              <Button variant="secondary" onClick={checkAgain} disabled={checking} aria-busy={checking}>
                {checking ? "Checking…" : "Check again"}
              </Button>
            </div>
          )}

          {rows.length > 0 ? (
            <div className="flex flex-col gap-4">
              <ul className="rounded-pass border-2 border-ink">
                {rows.map((row) => (
                  <Row key={row.pass.vendorLink} row={row} now={view.now} />
                ))}
              </ul>
              {createLink}
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              <p className="text-balance text-lead">Nothing going out today.</p>
              <p className="text-ink-soft">Only passes made in this browser show here.</p>
              {createLink}
            </div>
          )}
        </>
      )}
    </section>
  );
}
