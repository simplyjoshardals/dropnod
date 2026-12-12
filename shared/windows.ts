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
