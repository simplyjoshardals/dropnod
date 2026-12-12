import { describe, expect, it } from "vitest";
import { describeGeoError, formatReport } from "@/shared/spikeReport";

describe("spike report", () => {
  it("marks untested items and includes readings", () => {
    const text = formatReport({ openedFrom: "X app link", gps: "ok, accuracy 12 m" });
    expect(text).toContain("Opened from: X app link");
    expect(text).toContain("GPS: ok, accuracy 12 m");
    expect(text).toContain("Fragment at load: not tested");
  });

  it("names geolocation errors", () => {
    expect([1, 2, 3, 9].map(describeGeoError)).toEqual(["denied", "unavailable", "timeout", "error 9"]);
  });
});
