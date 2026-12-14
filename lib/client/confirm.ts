// What happens when the customer taps "Yes". The call, and the turning of its answer into a next step.
import type { CustomerCard } from "@/shared/card";
import { type ApiResult, authed } from "./api";

export type ConfirmOutcome =
  /** Saved. Show the new card (the barrier lifts). */
  | { kind: "done"; card: CustomerCard }
  /** The pass changed under the customer. Show the new card and ask them to look again. */
  | { kind: "changed"; card: CustomerCard }
  /** Yes is no longer possible (cancelled, delivered, time passed) or the link stopped working: load the real state. */
  | { kind: "reload" }
  /** Nothing was saved. Say why, and let them tap again. */
  | { kind: "failed"; message: string };

export const CONFIRM_MESSAGES = {
  offline: "Not confirmed yet. Check your internet, then tap Yes again.",
  timeout: "That took too long, so it was not confirmed. Tap Yes again.",
  rateLimited: "Too many tries. Wait a minute, then tap Yes again.",
  serverDown: "Something went wrong on our side. It was not confirmed. Tap Yes again in a moment.",
  changed: "This pass changed. Check the new details, then tap Yes again.",
} as const;

export function confirmOutcome(result: ApiResult<CustomerCard>): ConfirmOutcome {
  switch (result.kind) {
    case "offline":
      return { kind: "failed", message: CONFIRM_MESSAGES.offline };
    case "timeout":
      return { kind: "failed", message: CONFIRM_MESSAGES.timeout };
    case "ok":
      return result.data?.role === "c" ? { kind: "done", card: result.data } : { kind: "reload" };
    case "error": {
      if (result.status === 429) return { kind: "failed", message: CONFIRM_MESSAGES.rateLimited };
      if (result.error.code === "CONFLICT" && result.card?.role === "c") return { kind: "changed", card: result.card };
      if (result.status === 403 || result.status === 404 || result.error.code === "NOT_ALLOWED") return { kind: "reload" };
      return { kind: "failed", message: CONFIRM_MESSAGES.serverDown };
    }
  }
}

/** One tap: only `version` is sent, so nothing saved earlier can be wiped. */
export async function confirmCard(token: string, version: number): Promise<ConfirmOutcome> {
  return confirmOutcome(await authed<CustomerCard>("POST", "/api/card/confirm", token, { body: { version } }));
}
