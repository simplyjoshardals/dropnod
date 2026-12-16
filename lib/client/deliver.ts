// The rider enters the customer's PIN. The answer is turned into one outcome the screen can switch on.
// "delivered" is only ever returned for a 200 that carries a rider card whose status is DELIVERED, so a
// failed, slow or half-understood answer can never show success.
import type { RiderCard } from "@/shared/card";
import { deliverSchema } from "@/shared/schemas";
import { type ApiResult, authed } from "./api";

export type DeliverOutcome =
  | { kind: "delivered"; card: RiderCard }
  /** A wrong PIN. `triesLeft` is what the server says is left. */
  | { kind: "wrong"; triesLeft: number }
  | { kind: "locked" }
  /** The pass changed, or the link stopped working, or the answer was not understood: look at it again. */
  | { kind: "changed" }
  | { kind: "invalid" }
  /** No answer we can trust. The delivery may or may not have been saved, so it is never called a failure either. */
  | { kind: "not-recorded"; message: string };

export const DELIVER_MESSAGES = {
  offline: "Network is poor. Not yet recorded. Stay here until it is. Try again.",
  timeout: "This is taking too long. Not yet recorded. Stay here until it is. Try again.",
  rateLimited: "Too many tries. Not yet recorded. Wait a minute, then try again.",
  serverDown: "Something went wrong on our side. Not yet recorded. Stay here until it is. Try again.",
} as const;

export function deliverOutcome(result: ApiResult<RiderCard>): DeliverOutcome {
  switch (result.kind) {
    case "offline":
      return { kind: "not-recorded", message: DELIVER_MESSAGES.offline };
    case "timeout":
      return { kind: "not-recorded", message: DELIVER_MESSAGES.timeout };
    case "ok":
      return result.data?.role === "r" && result.data.status === "DELIVERED"
        ? { kind: "delivered", card: result.data }
        : { kind: "changed" };
    case "error": {
      const { status, error } = result;
      if (error.code === "WRONG_PIN") {
        return typeof error.triesLeft === "number" ? { kind: "wrong", triesLeft: Math.max(0, error.triesLeft) } : { kind: "changed" };
      }
      if (error.code === "PIN_LOCKED") return { kind: "locked" };
      if (error.code === "INVALID_INPUT") return { kind: "invalid" };
      if (status === 429) return { kind: "not-recorded", message: DELIVER_MESSAGES.rateLimited };
      if (status === 403 || status === 404 || error.code === "NOT_ALLOWED") return { kind: "changed" };
      return { kind: "not-recorded", message: DELIVER_MESSAGES.serverDown };
    }
  }
}

export async function deliverWithPin(
  token: string,
  pin: string,
  options: { timeoutMs?: number; fetchImpl?: typeof fetch } = {},
): Promise<DeliverOutcome> {
  // The same check the Worker makes, so a typo is caught here and never spends a try.
  if (!deliverSchema.safeParse({ pin }).success) return { kind: "invalid" };
  return deliverOutcome(await authed<RiderCard>("POST", "/api/card/deliver", token, { ...options, body: { pin } }));
}
