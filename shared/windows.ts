// Delivery windows are always two hours. All times are Unix seconds (UTC).
export const WINDOW_SECONDS = 2 * 60 * 60;
export const KEEP_AFTER_WINDOW = 72 * 60 * 60;
export const MAX_LIFETIME = 21 * 24 * 60 * 60;
export const MAX_DAYS_AHEAD = 14 * 24 * 60 * 60;

export function windowEnd(windowStart: number): number {
  return windowStart + WINDOW_SECONDS;
}

/** When the pass and its personal details are deleted: 72h after the window, never beyond 21 days from creation. */
export function expiresAt(windowEndTime: number, createdAt: number): number {
  return Math.min(windowEndTime + KEEP_AFTER_WINDOW, createdAt + MAX_LIFETIME);
}

/** null when the window is acceptable. */
export function checkWindowStart(windowStart: number, now: number): "ENDED" | "TOO_FAR" | null {
  if (windowEnd(windowStart) <= now) return "ENDED";
  if (windowStart > now + MAX_DAYS_AHEAD) return "TOO_FAR";
  return null;
}

/** True when the pass still exists while the window runs: `expiresAt` (72h after the window, capped at 21 days from creation) must fall after the window's end. A pass made long ago can fail this for a window far ahead. */
export function lifetimeCoversWindow(windowEndTime: number, createdAt: number): boolean {
  return expiresAt(windowEndTime, createdAt) > windowEndTime;
}

/** Plain-words reasons a window start is refused. One copy, used by the forms and the Worker. */
export const WINDOW_MESSAGES = {
  ENDED: "That time has already passed. Pick a later time.",
  TOO_FAR: "Pick a day within the next 14 days.",
  SAME: "That is the time already set. Pick a different time.",
  TOO_OLD: "This pass is too old for that time. Pick a sooner time, or make a new pass.",
} as const;