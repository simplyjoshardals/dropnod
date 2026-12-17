// Dates and delivery windows in Lagos time (UTC+1, no daylight saving).
// Pure arithmetic on Unix seconds, so a phone set to another timezone gets the same answers.
import { WINDOW_SECONDS } from "./windows";

const OFFSET = 3600;
const DAY = 86400;

/** The six two-hour windows offered on the form: 8AM to 8PM. */
export const WINDOW_START_HOURS = [8, 10, 12, 14, 16, 18] as const;

/** Unix seconds of 00:00 Lagos on the Lagos date that contains `ts`. */
export function lagosMidnight(ts: number): number {
  return Math.floor((ts + OFFSET) / DAY) * DAY - OFFSET;
}

/** "2026-12-13" for the Lagos date that contains `ts`. */
export function lagosDate(ts: number): string {
  return new Date((ts + OFFSET) * 1000).toISOString().slice(0, 10);
}

/** 00:00 Lagos on a "YYYY-MM-DD" date, or null if the text is not a real date. */
export function midnightOfDate(text: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const ms = Date.UTC(y, mo - 1, d);
  const check = new Date(ms);
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) return null;
  return ms / 1000 - OFFSET;
}

/** Window starts on the given Lagos day whose end is still in the future. */
export function availableWindows(dayMidnight: number, now: number): number[] {
  return WINDOW_START_HOURS.map((h) => dayMidnight + h * 3600).filter((start) => start + WINDOW_SECONDS > now);
}

export function lagosHour(ts: number): number {
  return new Date((ts + OFFSET) * 1000).getUTCHours();
}

function hourLabel(h: number): string {
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}${h < 12 || h === 24 ? "AM" : "PM"}`;
}

/** The clock time of a moment: 9:14AM, 12:05PM. */
export function formatTime(ts: number): string {
  const minutes = new Date((ts + OFFSET) * 1000).getUTCMinutes();
  const hour = hourLabel(lagosHour(ts));
  return `${hour.slice(0, -2)}:${String(minutes).padStart(2, "0")}${hour.slice(-2)}`;
}

/** 2PM to 4PM */
export function formatWindow(start: number): string {
  return `${hourLabel(lagosHour(start))} to ${hourLabel(lagosHour(start + WINDOW_SECONDS))}`;
}

/** Short form for buttons: 2–4PM, 10AM–12PM */
export function formatWindowShort(start: number): string {
  const a = hourLabel(lagosHour(start));
  const b = hourLabel(lagosHour(start + WINDOW_SECONDS));
  const sameHalf = a.slice(-2) === b.slice(-2);
  return sameHalf ? `${a.slice(0, -2)}–${b}` : `${a}–${b}`;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Mon 14 Dec" */
export function formatDate(ts: number): string {
  const d = new Date((lagosMidnight(ts) + OFFSET) * 1000);
  return `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

/** "Wed 30 Dec 2026" */
export function formatDateLong(ts: number): string {
  const d = new Date((lagosMidnight(ts) + OFFSET) * 1000);
  return `${formatDate(ts)} ${d.getUTCFullYear()}`;
}

/** "14 Dec" */
export function formatDayMonth(ts: number): string {
  return formatDate(ts).slice(4);
}

/** "today", "tomorrow", or "Mon 14 Dec". */
export function formatDay(ts: number, now: number): string {
  const day = lagosMidnight(ts);
  const today = lagosMidnight(now);
  if (day === today) return "today";
  if (day === today + DAY) return "tomorrow";
  return formatDate(day);
}
