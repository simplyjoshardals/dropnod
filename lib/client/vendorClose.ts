// The vendor closes a pass: cancels the delivery, marks it delivered without the PIN (with a reason), or deletes it.
// The calls, and the turning of each reply into a next step. Cancel and no-PIN reuse the outcomes of the vendor's
// other answers (vendorAnswer.ts); a delete has no card to return, so it has its own.
import type { VendorCard } from "@/shared/card";
import { type ApiResult, authed } from "./api";
import { loadSchemas } from "./loadSchemas";
import { ANSWER_MESSAGES, type AnswerOutcome, answerOutcome } from "./vendorAnswer";

export type DeleteOutcome =
  /** The pass is gone, and so are all three links. */
  | { kind: "deleted" }
  /** The pass changed under the vendor, so it was not deleted. Show the new card and say so. */
  | { kind: "changed"; card: VendorCard }
  /** Deleting is not possible any more, or the link stopped working: load the real state. */
  | { kind: "reload" }
  /** Nothing was deleted, or the reply never came. Say why, and let them try again. */
  | { kind: "failed"; message: string };

export const DELETE_TIMEOUT_MESSAGE = "This is taking too long. It may not have been deleted. Try again.";

/** What the three closing actions are to the screen: it passes the card's `version` and, for the no-PIN delivery, the reason. */
export interface VendorCloses {
  cancel: (version: number) => Promise<AnswerOutcome>;
  deliverNoPin: (version: number, reason: string) => Promise<AnswerOutcome>;
  remove: (version: number) => Promise<DeleteOutcome>;
}

type Options = { timeoutMs?: number; fetchImpl?: typeof fetch };

/** The vendor cancels the delivery. The customer sees Cancelled and the rider sees DO NOT GO when their pages ask next. */
export async function cancelDelivery(token: string, version: number, options: Options = {}): Promise<AnswerOutcome> {
  const rules = await loadSchemas();
  if (!rules) return { kind: "failed", message: ANSWER_MESSAGES.offline };
  const checked = rules.versionOnlySchema.safeParse({ version });
  if (!checked.success) return { kind: "invalid", fields: rules.fieldErrors(checked.error) };
  const result = await authed<VendorCard>("POST", "/api/card/cancel", token, { ...options, body: checked.data });
  return answerOutcome(result, (card) => card.status === "CANCELLED");
}

/** The vendor closes the pass as delivered without the PIN. The reason is checked here first, and again by the server. */
export async function deliverWithoutPin(token: string, version: number, reason: string, options: Options = {}): Promise<AnswerOutcome> {
  const rules = await loadSchemas();
  if (!rules) return { kind: "failed", message: ANSWER_MESSAGES.offline };
  const checked = rules.noPinSchema.safeParse({ version, reason });
  if (!checked.success) return { kind: "invalid", fields: rules.fieldErrors(checked.error) };
  const result = await authed<VendorCard>("POST", "/api/card/delivered-no-pin", token, { ...options, body: checked.data });
  // A retry after a lost reply is told CONFLICT with the card that already holds this answer: that counts as saved.
  return answerOutcome(
    result,
    (card) => card.status === "DELIVERED" && card.delivered?.via === "NO_PIN" && card.delivered.reason === checked.data.reason,
  );
}

/** Turns the reply to a delete into an outcome. A pass that is already gone is a deleted pass: that is what a retry after a lost reply meets. */
export function deleteOutcome(result: ApiResult<{ deleted?: boolean }>): DeleteOutcome {
  switch (result.kind) {
    case "offline":
      return { kind: "failed", message: ANSWER_MESSAGES.offline };
    case "timeout":
      return { kind: "failed", message: DELETE_TIMEOUT_MESSAGE };
    case "ok":
      return result.data?.deleted === true ? { kind: "deleted" } : { kind: "reload" };
    case "error": {
      const { status, error, card } = result;
      if (status === 404) return { kind: "deleted" };
      if (status === 429) return { kind: "failed", message: ANSWER_MESSAGES.rateLimited };
      if (error.code === "CONFLICT" && card?.role === "v") return { kind: "changed", card };
      if (status === 403 || error.code === "NOT_ALLOWED" || error.code === "INVALID_INPUT") return { kind: "reload" };
      return { kind: "failed", message: ANSWER_MESSAGES.serverDown };
    }
  }
}

/** The vendor deletes the pass, in any status. */
export async function deletePass(token: string, version: number, options: Options = {}): Promise<DeleteOutcome> {
  const rules = await loadSchemas();
  if (!rules) return { kind: "failed", message: ANSWER_MESSAGES.offline };
  const checked = rules.versionOnlySchema.safeParse({ version });
  if (!checked.success) return { kind: "reload" };
  return deleteOutcome(await authed<{ deleted?: boolean }>("DELETE", "/api/card", token, { ...options, body: checked.data }));
}
