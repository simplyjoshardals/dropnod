// The logic behind /new, kept out of the component so it can be tested.
import { createCardSchema, fieldErrors } from "@/shared/schemas";
import { checkWindowStart } from "@/shared/windows";
import type { ApiResult } from "./api";

export interface FormInput {
  vendorName: string;
  vendorPhone: string;
  buyerName: string;
  buyerPhone: string;
  item: string;
  riderName: string;
  riderPhone: string;
  contactOptIn: boolean;
  /** Unix seconds, or null when no time button is chosen. */
  windowStart: number | null;
}

export type Payload = Omit<ReturnType<typeof createCardSchema.parse>, "requestId">;
export type FormErrors = Record<string, string>;

const PLACEHOLDER_ID = "00000000-0000-4000-8000-000000000000";

const WINDOW_MESSAGE = {
  ENDED: "That time has already passed. Pick a later time.",
  TOO_FAR: "Pick a day within the next 14 days.",
} as const;

const REQUIRED: Record<string, string> = {
  vendorName: "Enter your business name.",
  buyerName: "Enter the customer’s name.",
  item: "Say what you are sending.",
  riderName: "Enter the rider’s name.",
};

/** "Required" says little. Say what to do in this box. */
export function friendlyErrors(errors: FormErrors): FormErrors {
  return Object.fromEntries(
    Object.entries(errors).map(([key, message]) => [key, message === "Required" ? (REQUIRED[key] ?? "Fill this in.") : message]),
  );
}

/** The same rules the server applies, so errors show before anything is sent. */
export function checkForm(
  input: FormInput,
  now: number,
): { ok: true; body: Record<string, unknown> } | { ok: false; errors: FormErrors } {
  const body = {
    vendorName: input.vendorName,
    vendorPhone: input.vendorPhone,
    buyerName: input.buyerName,
    buyerPhone: input.buyerPhone,
    item: input.item,
    riderName: input.riderName,
    riderPhone: input.riderPhone,
    contactOptIn: input.contactOptIn,
    windowStart: input.windowStart ?? undefined,
  };
  const errors: FormErrors = {};

  const parsed = createCardSchema.safeParse({ requestId: PLACEHOLDER_ID, ...body });
  if (!parsed.success) Object.assign(errors, fieldErrors(parsed.error));
  delete errors.requestId;

  if (input.windowStart === null) {
    errors.windowStart = "Pick a time.";
  } else {
    const problem = checkWindowStart(input.windowStart, now);
    if (problem) errors.windowStart = WINDOW_MESSAGE[problem];
  }
  if (errors.windowStart?.includes("Invalid input") || errors.windowStart === "Required") errors.windowStart = "Pick a time.";

  return Object.keys(errors).length > 0 ? { ok: false, errors: friendlyErrors(errors) } : { ok: true, body };
}

export interface RequestIdMemory {
  id: string;
  fingerprint: string;
}

/**
 * A retry of the same details reuses the request id, so the server can recognise it and make no
 * duplicate. If the details changed, the id must change too: the server answers a repeated id with
 * the ORIGINAL card, which would silently throw the edit away.
 */
export function pickRequestId(
  previous: RequestIdMemory | null,
  body: Record<string, unknown>,
  makeId: () => string = () => crypto.randomUUID(),
): RequestIdMemory {
  const fingerprint = JSON.stringify(body);
  return previous && previous.fingerprint === fingerprint ? previous : { id: makeId(), fingerprint };
}

const NOT_SENT = "Not sent. Your details are still here. Try again.";

/** Plain words for a send that did not work out. Field errors from the server are handled separately. */
export function failureMessage(result: ApiResult<unknown>): string {
  if (result.kind === "offline") return `Network is poor. ${NOT_SENT}`;
  if (result.kind === "timeout") return `This is taking too long. ${NOT_SENT}`;
  if (result.kind === "error") {
    if (result.error.code === "RATE_LIMITED") return "Too many tries. Wait a minute, then try again. Your details are still here.";
    if (result.error.code === "INVALID_INPUT") return "Some details need fixing. Check the boxes marked above.";
    return `Something went wrong on our side. ${NOT_SENT}`;
  }
  return NOT_SENT;
}
