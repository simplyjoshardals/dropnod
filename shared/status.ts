// The five states of a delivery pass, and the only ways to move between them.
// This is the "Status rules" table in docs/DATA_MODEL.md as code.
export const STATUSES = [
  "AWAITING_BUYER",
  "CONFIRMED",
  "RESCHEDULE_REQUESTED",
  "DELIVERED",
  "CANCELLED",
] as const;

export type Status = (typeof STATUSES)[number];

/** Wrong PINs allowed before the card is locked. */
export const MAX_PIN_TRIES = 5;

/** v = vendor, c = customer (buyer), r = rider. */
export type Role = "v" | "c" | "r";

export type Action =
  | "confirm"
  | "requestReschedule"
  | "approveReschedule"
  | "declineReschedule"
  | "changeWindow"
  | "deliverWithPin"
  | "deliverWithoutPin"
  | "cancel";

type Rule = { by: Role; from: readonly Status[]; to: Status };

const OPEN: readonly Status[] = ["AWAITING_BUYER", "CONFIRMED", "RESCHEDULE_REQUESTED"];

const RULES: Record<Action, Rule> = {
  confirm: { by: "c", from: ["AWAITING_BUYER", "CONFIRMED"], to: "CONFIRMED" },
  requestReschedule: { by: "c", from: ["AWAITING_BUYER", "CONFIRMED"], to: "RESCHEDULE_REQUESTED" },
  approveReschedule: { by: "v", from: ["RESCHEDULE_REQUESTED"], to: "CONFIRMED" },
  declineReschedule: { by: "v", from: ["RESCHEDULE_REQUESTED"], to: "AWAITING_BUYER" },
  // Setting another window is also how a vendor answers a requested time.
  changeWindow: { by: "v", from: OPEN, to: "AWAITING_BUYER" },
  // Only after the customer says yes: they see the PIN only then, so on an awaiting pass it could only be guessed.
  deliverWithPin: { by: "r", from: ["CONFIRMED"], to: "DELIVERED" },
  deliverWithoutPin: { by: "v", from: OPEN, to: "DELIVERED" },
  cancel: { by: "v", from: OPEN, to: "CANCELLED" },
};

/** The status after `action`, or null when the action is not allowed from `status`. */
export function nextStatus(status: Status, action: Action): Status | null {
  const rule = RULES[action];
  return rule.from.includes(status) ? rule.to : null;
}

/** Which role may perform the action. */
export function canAct(role: Role, action: Action): boolean {
  return RULES[action].by === role;
}

/** Delivered and Cancelled can never change. */
export function isFinal(status: Status): boolean {
  return status === "DELIVERED" || status === "CANCELLED";
}
