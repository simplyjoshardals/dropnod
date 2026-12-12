import type { Status } from "./status";

// "lifting" is only the short animation between down and up.
export type BarrierState = "down" | "lifting" | "up";

// Where the barrier rests for a given pass status.
export function restingBarrier(status: Status): Exclude<BarrierState, "lifting"> {
  switch (status) {
    case "CONFIRMED":
    case "DELIVERED":
      return "up";
    case "AWAITING_BUYER":
    case "RESCHEDULE_REQUESTED":
    case "CANCELLED":
      return "down";
  }
}
