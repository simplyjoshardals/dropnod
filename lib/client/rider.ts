// The vendor adds a rider or swaps the rider. The call, and the turning of its answer into a next step.
// Swapping kills every earlier rider link, so a saved card carries the NEW rider link in `links.rider`.
import type { VendorCard } from "@/shared/card";
import { type ApiResult, authed } from "./api";
import { loadSchemas } from "./loadSchemas";

export interface RiderDetails {
  name: string;
  phone: string;
}

export type RiderOutcome =
  /** Saved. Show the new card: its rider link is the new one, and the old one no longer works. */
  | { kind: "saved"; card: VendorCard }
  /** The pass changed under the vendor and the rider is not what they typed. Show the new card, keep what they typed. */
  | { kind: "changed"; card: VendorCard }
  /** Changing the rider is no longer possible (delivered, cancelled) or the link stopped working: load the real state. */
  | { kind: "reload" }
  /** Something typed is not allowed. One message per field (`riderName`, `riderPhone`). */
  | { kind: "invalid"; fields: Record<string, string> }
  /** Nothing was saved. Say why, and let them try again. */
  | { kind: "failed"; message: string };

export const RIDER_MESSAGES = {
  offline: "Network is poor. The rider was not changed. Your details are still here. Try again.",
  timeout: "This is taking too long. The rider was not changed. Your details are still here. Try again.",
  rateLimited: "Too many tries. Your details are still here. Wait a minute, then try again.",
  serverDown: "Something went wrong on our side. The rider was not changed. Your details are still here. Try again.",
  changed: "This pass changed. Check the rider named above, then save again.",
} as const;

type Sent = ReturnType<typeof import("@/shared/schemas").riderSchema.parse>;

/** Is the rider we tried to save already on the card? True when an earlier try got through but its reply was lost. */
const alreadySaved = (card: VendorCard, sent: Sent) =>
  card.rider !== null && card.rider.name === sent.riderName && card.rider.phone === sent.riderPhone;

export function riderOutcome(result: ApiResult<VendorCard>, sent: Sent): RiderOutcome {
  switch (result.kind) {
    case "offline":
      return { kind: "failed", message: RIDER_MESSAGES.offline };
    case "timeout":
      return { kind: "failed", message: RIDER_MESSAGES.timeout };
    case "ok":
      return result.data?.role === "v" ? { kind: "saved", card: result.data } : { kind: "reload" };
    case "error": {
      const { status, error, card } = result;
      if (status === 429) return { kind: "failed", message: RIDER_MESSAGES.rateLimited };
      if (error.code === "CONFLICT" && card?.role === "v") {
        return alreadySaved(card, sent) ? { kind: "saved", card } : { kind: "changed", card };
      }
      if (error.code === "INVALID_INPUT") return { kind: "invalid", fields: error.fields ?? {} };
      if (status === 403 || status === 404 || error.code === "NOT_ALLOWED") return { kind: "reload" };
      return { kind: "failed", message: RIDER_MESSAGES.serverDown };
    }
  }
}

export async function saveRider(
  token: string,
  version: number,
  rider: RiderDetails,
  options: { timeoutMs?: number; fetchImpl?: typeof fetch } = {},
): Promise<RiderOutcome> {
  const rules = await loadSchemas();
  if (!rules) return { kind: "failed", message: RIDER_MESSAGES.offline };
  const { fieldErrors, riderSchema } = rules;
  // The same schema the Worker uses: it trims the name and writes the number as 234XXXXXXXXXX.
  const checked = riderSchema.safeParse({ version, riderName: rider.name, riderPhone: rider.phone });
  if (!checked.success) return { kind: "invalid", fields: fieldErrors(checked.error) };
  return riderOutcome(await authed<VendorCard>("PUT", "/api/card/rider", token, { ...options, body: checked.data }), checked.data);
}
