// Saving "where should the rider stop?". It uses the confirm endpoint: fields that are not sent keep
// what is already saved, so a save can add or replace details but never wipes them.
import type { CustomerCard } from "@/shared/card";
import { confirmSchema, fieldErrors } from "@/shared/schemas";
import { type ApiResult, authed } from "./api";

export interface Directions {
  landmark: string;
  gateCode: string;
  instruction: string;
  /** The location the customer chose to attach, if any. */
  pin: { lat: number; lng: number } | null;
}

export type SaveOutcome =
  | { kind: "saved"; card: CustomerCard }
  /** The pass changed under the customer and their details are not on it. Keep what they typed. */
  | { kind: "changed"; card: CustomerCard }
  /** Saving is no longer possible (cancelled, delivered, time passed) or the link stopped working. */
  | { kind: "reload" }
  /** Something typed is not allowed. One message per field. */
  | { kind: "invalid"; fields: Record<string, string> }
  /** Every box is empty and there is no location: nothing was sent. */
  | { kind: "empty" }
  | { kind: "failed"; message: string };

export const DETAILS_MESSAGES = {
  offline: "Network is poor. Not sent. Your details are still here. Try again.",
  timeout: "This is taking too long. Not sent. Your details are still here. Try again.",
  rateLimited: "Too many tries. Your details are still here. Wait a minute, then try again.",
  serverDown: "Something went wrong on our side. Not sent. Your details are still here. Try again.",
  changed: "This pass changed. Check it, then save again.",
} as const;

type Sent = ReturnType<typeof confirmSchema.parse>;

/** Is everything we tried to save already on the card? True when an earlier try got through but its reply was lost. */
function alreadySaved(card: CustomerCard, sent: Sent): boolean {
  return (["landmark", "gateCode", "instruction", "lat", "lng"] as const).every(
    (key) => sent[key] === undefined || sent[key] === card[key],
  );
}

export function saveOutcome(result: ApiResult<CustomerCard>, sent: Sent): SaveOutcome {
  switch (result.kind) {
    case "offline":
      return { kind: "failed", message: DETAILS_MESSAGES.offline };
    case "timeout":
      return { kind: "failed", message: DETAILS_MESSAGES.timeout };
    case "ok":
      return result.data?.role === "c" ? { kind: "saved", card: result.data } : { kind: "reload" };
    case "error": {
      const { status, error, card } = result;
      if (status === 429) return { kind: "failed", message: DETAILS_MESSAGES.rateLimited };
      if (error.code === "CONFLICT" && card?.role === "c") {
        return alreadySaved(card, sent) ? { kind: "saved", card } : { kind: "changed", card };
      }
      if (error.code === "INVALID_INPUT") return { kind: "invalid", fields: error.fields ?? {} };
      if (status === 403 || status === 404 || error.code === "NOT_ALLOWED") return { kind: "reload" };
      return { kind: "failed", message: DETAILS_MESSAGES.serverDown };
    }
  }
}

export async function saveDirections(
  token: string,
  version: number,
  directions: Directions,
  options: { timeoutMs?: number; fetchImpl?: typeof fetch } = {},
): Promise<SaveOutcome> {
  const { pin, ...text } = directions;
  // The same schema the Worker uses: it trims, and turns an empty box into "not sent".
  const checked = confirmSchema.safeParse({ version, ...text, ...pin });
  if (!checked.success) return { kind: "invalid", fields: fieldErrors(checked.error) };
  const body = checked.data;
  // Without this, an all-empty save would be answered "200, already confirmed" and look like a save.
  if ([body.landmark, body.gateCode, body.instruction, body.lat].every((v) => v === undefined)) return { kind: "empty" };
  return saveOutcome(await authed<CustomerCard>("POST", "/api/card/confirm", token, { ...options, body }), body);
}
