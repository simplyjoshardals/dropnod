import { describe, expect, it } from "vitest";
import { type Action, canAct, isFinal, nextStatus, STATUSES } from "@/shared/status";

const A = "AWAITING_BUYER", C = "CONFIRMED", R = "RESCHEDULE_REQUESTED", D = "DELIVERED", X = "CANCELLED";

// Every allowed move, straight from the Status rules table in DATA_MODEL.md.
const ALLOWED: [string, Action, string][] = [
  [A, "confirm", C], [C, "confirm", C],
  [A, "requestReschedule", R], [C, "requestReschedule", R],
  [R, "approveReschedule", C],
  [R, "declineReschedule", A],
  [A, "changeWindow", A], [C, "changeWindow", A], [R, "changeWindow", A],
  [C, "deliverWithPin", D],
  [A, "deliverWithoutPin", D], [C, "deliverWithoutPin", D], [R, "deliverWithoutPin", D],
  [A, "cancel", X], [C, "cancel", X], [R, "cancel", X],
];

const ACTIONS: Action[] = ["confirm", "requestReschedule", "approveReschedule", "declineReschedule", "changeWindow", "deliverWithPin", "deliverWithoutPin", "cancel"];

describe("nextStatus", () => {
  it.each(ALLOWED)("%s + %s -> %s", (from, action, to) => {
    expect(nextStatus(from as never, action)).toBe(to);
  });

  it("refuses every move that is not in the table", () => {
    for (const status of STATUSES) {
      for (const action of ACTIONS) {
        const allowed = ALLOWED.some(([f, a]) => f === status && a === action);
        if (!allowed) expect(nextStatus(status, action), `${status} + ${action}`).toBeNull();
      }
    }
  });

  it("never moves out of Delivered or Cancelled", () => {
    for (const action of ACTIONS) {
      expect(nextStatus(D, action)).toBeNull();
      expect(nextStatus(X, action)).toBeNull();
    }
  });

  it("does not let the rider deliver while a new time is requested", () => {
    expect(nextStatus(R, "deliverWithPin")).toBeNull();
  });

  it("does not let the rider deliver with a PIN before the customer has said yes", () => {
    expect(nextStatus(A, "deliverWithPin")).toBeNull();
  });
});

describe("canAct and isFinal", () => {
  it("matches who does what", () => {
    expect(canAct("c", "confirm")).toBe(true);
    expect(canAct("v", "confirm")).toBe(false);
    expect(canAct("r", "deliverWithPin")).toBe(true);
    expect(canAct("c", "deliverWithPin")).toBe(false);
    expect(canAct("v", "cancel")).toBe(true);
    expect(canAct("r", "cancel")).toBe(false);
  });
  it("marks final states", () => {
    expect(STATUSES.filter(isFinal)).toEqual([D, X]);
  });
});
