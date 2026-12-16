import { describe, expect, it } from "vitest";
import { directionsUrl } from "@/lib/client/maps";

describe("directionsUrl", () => {
  it("points Google Maps at the pin", () => {
    expect(directionsUrl(6.5244, 3.3792)).toBe("https://www.google.com/maps/dir/?api=1&destination=6.5244,3.3792");
  });
  it("gives no link without a usable pin", () => {
    for (const [lat, lng] of [[null, 3], [6, null], [91, 3], [6, 181], [Number.NaN, 3]] as const) {
      expect(directionsUrl(lat, lng)).toBeNull();
    }
  });
});
