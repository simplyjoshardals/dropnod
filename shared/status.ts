// The five states of a delivery pass. T1.1 adds the rules for moving between them.
export const STATUSES = [
  "AWAITING_BUYER",
  "CONFIRMED",
  "RESCHEDULE_REQUESTED",
  "DELIVERED",
  "CANCELLED",
] as const;

export type Status = (typeof STATUSES)[number];
