// The customer asks for a new time. The call, and the turning of its answer into a next step.
// The server treats asking again with exactly what is already asked as success, so a lost reply and a retry end well.
import type { CustomerCard } from "@/shared/card";
import { fieldErrors, rescheduleSchema } from "@/shared/schemas";
import { type ApiResult, authed } from "./api";

/** What the form holds. `windowStart` is null until a time is chosen; `note` may be empty. At least one is needed. */
export interface RescheduleDetails {
  windowStart: number | null;
  note: string;
}

export type RescheduleOutcome =
  /** Saved. Show the new card: it is waiting on the vendor, with the request shown. */
  | { kind: "done"; card: CustomerCard }
  /** The pass changed under the customer (and not into what they asked). Show the new card, keep what they typed. */
  | { kind: "changed"; card: CustomerCard }
  /** A request is no longer possible (delivered, cancelled, already waiting) or the link stopped working: load the real state. */
  | { kind: "reload" }
  /** Something is not allowed. One message per field (`windowStart`, `note`). */
  | { kind: "invalid"; fields: Record<string, string> }
  /** Nothing was saved. Say why, and let them try again. */
  | { kind: "failed"; message: string };

export const RESCHEDULE_MESSAGES = {
  offline: "Network is poor. Your request was not sent. Your details are still here. Try again.",
  timeout: "This is taking too long. Your request was not sent. Your details are still here. Try again.",
  rateLimited: "Too many tries. Your details are still here. Wait a minute, then try again.",
  serverDown: "Something went wrong on our side. Your request was not sent. Your details are still here. Try again.",
  changed: "This pass changed. Check the details above, then send your request again.",
} as const;

export function rescheduleOutcome(result: ApiResult<CustomerCard>): RescheduleOutcome {
  switch (result.kind) {
    case "offline":
      return { kind: "failed", message: RESCHEDULE_MESSAGES.offline };
    case "timeout":
      return { kind: "failed", message: RESCHEDULE_MESSAGES.timeout };
    case "ok":
      return result.data?.role === "c" ? { kind: "done", card: result.data } : { kind: "reload" };
    case "error": {
      const { status, error, card } = result;
      if (status === 429) return { kind: "failed", message: RESCHEDULE_MESSAGES.rateLimited };
      if (error.code === "CONFLICT" && card?.role === "c") return { kind: "changed", card };
      if (error.code === "INVALID_INPUT") return { kind: "invalid", fields: error.fields ?? {} };
      if (status === 403 || status === 404 || error.code === "NOT_ALLOWED") return { kind: "reload" };
      return { kind: "failed", message: RESCHEDULE_MESSAGES.serverDown };
    }
  }
}

export async function requestNewTime(
  token: string,
  version: number,
  details: RescheduleDetails,
  options: { timeoutMs?: number; fetchImpl?: typeof fetch } = {},
): Promise<RescheduleOutcome> {
  // The same schema the Worker uses: it trims the note and drops it when it is empty, and needs a time or a note.
  const checked = rescheduleSchema.safeParse({
    version,
    windowStart: details.windowStart ?? undefined,
    note: details.note,
  });
  if (!checked.success) return { kind: "invalid", fields: fieldErrors(checked.error) };
  return rescheduleOutcome(await authed<CustomerCard>("POST", "/api/card/reschedule", token, { ...options, body: checked.data }));
}
