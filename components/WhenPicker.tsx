"use client";

import { WarningIcon } from "@phosphor-icons/react/dist/ssr";
import { useEffect, useState, useSyncExternalStore } from "react";
import { ChoiceButtons } from "@/components/ChoiceButtons";
import { DateField } from "@/components/DateField";
import { availableWindows, formatDateLong, formatDayMonth, formatWindowShort, lagosDate, lagosMidnight, midnightOfDate } from "@/shared/lagos";

type Day = "today" | "tomorrow" | "other";

const DAY_SECONDS = 86400;

/** Whole minutes since the epoch, or null on the server. Updates every 30 seconds so ended windows disappear. */
function useMinute(): number | null {
  return useSyncExternalStore(
    (notify) => {
      const timer = setInterval(notify, 30_000);
      return () => clearInterval(timer);
    },
    () => Math.floor(Date.now() / 60_000),
    () => null,
  );
}

/**
 * Which day, then which two-hour window, written the same way as "When" on /new: Today, Tomorrow or another
 * day within 14 days, then big time buttons. Nothing is chosen at first. `value` is the start of the chosen
 * window, or null. A window that is no longer on offer (the day changed, or its time ended) is dropped.
 * It renders its parts straight into the form that holds it.
 */
export function WhenPicker({ value, onChange, error }: { value: number | null; onChange: (start: number | null) => void; error?: string }) {
  const minute = useMinute();
  const now = minute === null ? null : minute * 60;
  const [day, setDay] = useState<Day | null>(null);
  const [otherDate, setOtherDate] = useState("");

  const today = now === null ? null : lagosMidnight(now);
  const todayWindows = now === null || today === null ? [] : availableWindows(today, now);
  const activeDay: Day = day ?? (todayWindows.length > 0 || now === null ? "today" : "tomorrow");
  const dayMidnight =
    today === null ? null : activeDay === "today" ? today : activeDay === "tomorrow" ? today + DAY_SECONDS : midnightOfDate(otherDate);
  const windows = now === null || dayMidnight === null ? [] : availableWindows(dayMidnight, now);

  // A window that is no longer on offer is not kept: the person would otherwise send a time they cannot see.
  useEffect(() => {
    if (value !== null && now !== null && !windows.includes(value)) onChange(null);
  });

  if (now === null || today === null) return <div className="min-h-40" aria-hidden="true" />;

  return (
    <>
      <ChoiceButtons
        legend="Which day?"
        name="day"
        minWidth="5rem"
        value={activeDay}
        onChange={(v) => {
          setDay(v as Day);
          onChange(null);
        }}
        choices={[
          { value: "today", label: "Today", sub: formatDayMonth(today) },
          { value: "tomorrow", label: "Tomorrow", sub: formatDayMonth(today + DAY_SECONDS) },
          { value: "other", label: "Other day" },
        ]}
      />
      {activeDay === "other" && (
        <DateField
          label="Pick a date"
          name="otherDate"
          shown={dayMidnight === null ? null : formatDateLong(dayMidnight)}
          min={lagosDate(now)}
          max={lagosDate(now + 14 * DAY_SECONDS)}
          value={otherDate}
          onChange={(v) => {
            setOtherDate(v);
            onChange(null);
          }}
        />
      )}
      {windows.length > 0 ? (
        <ChoiceButtons
          legend="Which time?"
          name="window"
          display
          value={value === null ? null : String(value)}
          onChange={(v) => onChange(Number(v))}
          choices={windows.map((w) => ({ value: String(w), label: formatWindowShort(w) }))}
          error={error}
        />
      ) : (
        <>
          <p className="font-bold">
            {activeDay === "other" && dayMidnight === null ? "Pick a date to see the times." : "No times left on this day. Pick another day."}
          </p>
          {error && (
            <p className="flex items-start gap-2 font-bold text-stop">
              <WarningIcon aria-hidden="true" weight="fill" size={22} className="mt-0.5 shrink-0" />
              {error}
            </p>
          )}
        </>
      )}
    </>
  );
}
