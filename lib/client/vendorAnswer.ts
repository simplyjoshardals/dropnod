// The vendor answers a new time the customer asked for (approve or keep the old time), or sets another window.
// The calls, and the turning of each answer into a next step. Used by components/AnswerBlock.tsx and MoveTimeForm.tsx.
import type { VendorCard } from "@/shared/card";
import { type ApiResult, authed } from "./api";
import { loadSchemas } from "./loadSchemas";

export type AnswerOutcome =
  /** Saved. Show the new card, and say what the customer and the rider now see. */
  | { kind: "saved"; card: VendorCard }
  /** The pass changed under the vendor and the answer did not go through. Show the new card and say so. */
  | { kind: "changed"; card: VendorCard }
  /** The answer is no longer possible, or the link stopped working: load the real state. */
  | { kind: "reload" }
  /** The server refused the time. `windowStart` holds the words (it has passed, too far ahead, already set, pass too old). */
  | { kind: "invalid"; fields: Record<string, string> }
  /** Nothing was saved, or the reply never came. Say why, and let them try again. */
  | { kind: "failed"; message: string };

export const ANSWER_MESSAGES = {
  offline: "Network is poor. Nothing was changed. Try again.",
  timeout: "This is taking too long. It may not have saved. Try again.",
  rateLimited: "Too many tries. Nothing was changed. Wait a minute, then try again.",
  serverDown: "Something went wrong on our side. Nothing was changed. Try again.",
  changed: "This pass changed while you were looking. Check it, then try again.",
  pickATime: "Pick a day and a time.",
} as const;

/** What the three answers are to the screen: it passes the card's `version` and the times it is showing. */
export interface VendorAnswers {
  /** Approve the time the customer asked for. `requestedStart` is the time on screen. */
  approve: (version: number, requestedStart: number) => Promise<AnswerOutcome>;
  /** Keep the old time. `keptStart` is the pass's current window, which stays. */
  decline: (version: number, keptStart: number) => Promise<AnswerOutcome>;
  /** Set another window. `null` is "nothing picked yet". */
  move: (version: number, windowStart: number | null) => Promise<AnswerOutcome>;
}

type Options = { timeoutMs?: number; fetchImpl?: typeof fetch };

/**
 * Turns the reply into an outcome. `landed` says whether a card is what the pass looks like after THIS answer: a
 * try whose reply was lost still got through, and its retry is told CONFLICT with that card, which counts as saved.
 */
export function answerOutcome(result: ApiResult<VendorCard>, landed: (card: VendorCard) => boolean): AnswerOutcome {
  switch (result.kind) {
    case "offline":
      return { kind: "failed", message: ANSWER_MESSAGES.offline };
    case "timeout":
      return { kind: "failed", message: ANSWER_MESSAGES.timeout };
    case "ok":
      return result.data?.role === "v" ? { kind: "saved", card: result.data } : { kind: "reload" };
    case "error": {
      const { status, error, card } = result;
      if (status === 429) return { kind: "failed", message: ANSWER_MESSAGES.rateLimited };
      if (error.code === "CONFLICT" && card?.role === "v") return landed(card) ? { kind: "saved", card } : { kind: "changed", card };
      if (error.code === "INVALID_INPUT") return { kind: "invalid", fields: error.fields ?? {} };
      if (status === 403 || status === 404 || error.code === "NOT_ALLOWED") return { kind: "reload" };
      return { kind: "failed", message: ANSWER_MESSAGES.serverDown };
    }
  }
}

/** The vendor says yes to the time on screen. The Worker takes the time from the saved request, so only the version is sent. */
export async function approveNewTime(token: string, version: number, requestedStart: number, options: Options = {}): Promise<AnswerOutcome> {
  const rules = await loadSchemas();
  if (!rules) return { kind: "failed", message: ANSWER_MESSAGES.offline };
  const checked = rules.versionOnlySchema.safeParse({ version });
  if (!checked.success) return { kind: "invalid", fields: rules.fieldErrors(checked.error) };
  const result = await authed<VendorCard>("POST", "/api/card/reschedule/approve", token, { ...options, body: checked.data });
  return answerOutcome(result, (card) => card.status === "CONFIRMED" && card.reschedule === null && card.windowStart === requestedStart);
}

/** The vendor keeps the old time. The customer is asked to say yes to it again. */
export async function declineNewTime(token: string, version: number, keptStart: number, options: Options = {}): Promise<AnswerOutcome> {
  const rules = await loadSchemas();
  if (!rules) return { kind: "failed", message: ANSWER_MESSAGES.offline };
  const checked = rules.versionOnlySchema.safeParse({ version });
  if (!checked.success) return { kind: "invalid", fields: rules.fieldErrors(checked.error) };
  const result = await authed<VendorCard>("POST", "/api/card/reschedule/decline", token, { ...options, body: checked.data });
  const open = (card: VendorCard) => card.status === "AWAITING_BUYER" || card.status === "CONFIRMED";
  return answerOutcome(result, (card) => open(card) && card.reschedule === null && card.windowStart === keptStart);
}

/** The vendor sets another window. Any request is cleared and the customer is asked to say yes to the new time. */
export async function moveTime(token: string, version: number, windowStart: number | null, options: Options = {}): Promise<AnswerOutcome> {
  if (windowStart === null) return { kind: "invalid", fields: { windowStart: ANSWER_MESSAGES.pickATime } };
  const rules = await loadSchemas();
  if (!rules) return { kind: "failed", message: ANSWER_MESSAGES.offline };
  const checked = rules.windowSchema.safeParse({ version, windowStart });
  if (!checked.success) return { kind: "invalid", fields: rules.fieldErrors(checked.error) };
  const result = await authed<VendorCard>("PUT", "/api/card/window", token, { ...options, body: checked.data });
  return answerOutcome(result, (card) => card.status !== "CANCELLED" && card.reschedule === null && card.windowStart === windowStart);
}
