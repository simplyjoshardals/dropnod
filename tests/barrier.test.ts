import { describe, expect, it } from "vitest";
import { restingBarrier } from "@/shared/barrier";
import { STATUSES } from "@/shared/status";

describe("restingBarrier", () => {
  it("is up once the delivery can go ahead or is done", () => {
    expect(restingBarrier("CONFIRMED")).toBe("up");
    expect(restingBarrier("DELIVERED")).toBe("up");
  });

  it("is down while the customer has not answered, wants a new time, or it is cancelled", () => {
    expect(restingBarrier("AWAITING_BUYER")).toBe("down");
    expect(restingBarrier("RESCHEDULE_REQUESTED")).toBe("down");
    expect(restingBarrier("CANCELLED")).toBe("down");
  });

  it("never rests in the lifting state", () => {
    for (const status of STATUSES) {
      expect(restingBarrier(status)).not.toBe("lifting");
    }
  });
});
