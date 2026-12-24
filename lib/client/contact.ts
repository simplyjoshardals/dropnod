// The vendor takes their number off the opt-in list ("Stop contacting me"): the call, and the turning of its reply
// into a next step.
import type { VendorCard } from "@/shared/card";
import { type ApiResult, authed } from "./api";

export type WithdrawOutcome =
  /** The number is off the list. */
  | { kind: "withdrawn"; card: VendorCard }
  /** The link stopped working: load the real state. */
  | { kind: "reload" }
  /** The reply was an error or never came. Say why, and let them try again (asking twice is harmless). */
  | { kind: "failed"; message: string };

export const WITHDRAW_MESSAGES = {
  offline: "Network is poor. You are still on the list. Try again.",
  timeout: "This is taking too long. You may still be on the list. Try again.",
  rateLimited: "Too many tries. You are still on the list. Wait a minute, then try again.",
  serverDown: "Something went wrong on our side. Try again.",
} as const;

export function withdrawOutcome(result: ApiResult<VendorCard>): WithdrawOutcome {
  switch (result.kind) {
    case "offline":
      return { kind: "failed", message: WITHDRAW_MESSAGES.offline };
    case "timeout":
      return { kind: "failed", message: WITHDRAW_MESSAGES.timeout };
    case "ok":
      // Only a card that says so counts: never tell someone they are off the list on a reply we cannot read.
      return result.data?.role === "v" && result.data.contactOptIn === false
        ? { kind: "withdrawn", card: result.data }
        : { kind: "failed", message: WITHDRAW_MESSAGES.serverDown };
    case "error":
      if (result.status === 429) return { kind: "failed", message: WITHDRAW_MESSAGES.rateLimited };
      if (result.status === 403 || result.status === 404) return { kind: "reload" };
      return { kind: "failed", message: WITHDRAW_MESSAGES.serverDown };
  }
}

export async function withdrawContact(
  token: string,
  options: { timeoutMs?: number; fetchImpl?: typeof fetch } = {},
): Promise<WithdrawOutcome> {
  return withdrawOutcome(await authed<VendorCard>("DELETE", "/api/card/contact", token, options));
}
