import { describe, expect, it } from "vitest";
import { checkWindowStart, expiresAt, lifetimeCoversWindow, windowEnd } from "@/shared/windows";

const H = 3600, DAY = 86400, NOW = 1_800_000_000;

describe("windows", () => {
  it("is always two hours", () => expect(windowEnd(NOW)).toBe(NOW + 2 * H));

  it("expires 72h after the window", () => {
    expect(expiresAt(NOW + 2 * H, NOW)).toBe(NOW + 2 * H + 72 * H);
  });
  it("is capped at 21 days from creation", () => {
    const farEnd = NOW + 20 * DAY;
    expect(expiresAt(farEnd, NOW)).toBe(NOW + 21 * DAY);
  });

  it("accepts a window that has started but not ended", () => {
    expect(checkWindowStart(NOW - H, NOW)).toBeNull();
  });
  it("rejects a window that has ended, including exactly at its end", () => {
    expect(checkWindowStart(NOW - 3 * H, NOW)).toBe("ENDED");
    expect(checkWindowStart(NOW - 2 * H, NOW)).toBe("ENDED");
  });
  it("accepts up to 14 days ahead and rejects beyond", () => {
    expect(checkWindowStart(NOW + 14 * DAY, NOW)).toBeNull();
    expect(checkWindowStart(NOW + 14 * DAY + 1, NOW)).toBe("TOO_FAR");
  });

  it("covers a window when the pass still exists after it ends", () => {
    expect(lifetimeCoversWindow(NOW + 2 * H, NOW)).toBe(true);
    // Made 10 days ago, window 10.5 days ahead: the 21-day cap (day 11) is still after the window's end.
    expect(lifetimeCoversWindow(NOW + 10.5 * DAY + 2 * H, NOW - 10 * DAY)).toBe(true);
  });
  it("does not cover a window that ends after the pass's 21-day cap", () => {
    // Made 20 days ago, window 10 days ahead: the pass is gone on day 1 from now.
    expect(lifetimeCoversWindow(NOW + 10 * DAY + 2 * H, NOW - 20 * DAY)).toBe(false);
    // Exactly at the cap is not enough: the pass must outlive the window.
    expect(lifetimeCoversWindow(NOW + 21 * DAY, NOW)).toBe(false);
  });
});