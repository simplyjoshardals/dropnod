import { afterEach, describe, expect, it, vi } from "vitest";
import { formatDistance, GIVE_UP_AFTER_MS, readLocation } from "@/lib/client/location";

type Locator = Pick<Geolocation, "getCurrentPosition">;

const found = (latitude: number, longitude: number, accuracy: number): Locator => ({
  getCurrentPosition: (ok) => ok({ coords: { latitude, longitude, accuracy } } as GeolocationPosition),
});
const refused = (code: number): Locator => ({
  getCurrentPosition: (_ok, fail) => fail?.({ code } as GeolocationPositionError),
});

afterEach(() => vi.useRealTimers());

describe("formatDistance", () => {
  it("uses metres below 1 km and kilometres from there", () => {
    expect([300, 999, 1000, 1500, 50000].map(formatDistance)).toEqual(["300 m", "999 m", "1 km", "1.5 km", "50 km"]);
  });
});

describe("readLocation", () => {
  it("gives a good reading up to and including 100 metres", async () => {
    expect(await readLocation(found(6.5, 3.3, 100))).toEqual({ kind: "good", lat: 6.5, lng: 3.3, accuracyM: 100 });
  });
  it("calls anything worse than 100 metres weak, but still returns the position", async () => {
    expect(await readLocation(found(6.5, 3.3, 101))).toEqual({ kind: "weak", lat: 6.5, lng: 3.3, accuracyM: 101 });
  });
  it("keeps up to 1 km as weak, and gives no position for anything worse", async () => {
    expect((await readLocation(found(6.5, 3.3, 1000))).kind).toBe("weak");
    expect(await readLocation(found(6.5, 3.3, 1001))).toEqual({ kind: "too-rough", accuracyM: 1001 });
  });
  it("does not trust a position with an accuracy it cannot read", async () => {
    expect(await readLocation(found(6.5, 3.3, Number.NaN))).toEqual({ kind: "too-rough", accuracyM: Infinity });
  });
  it("refuses coordinates that cannot be real", async () => {
    for (const [lat, lng] of [[Number.NaN, 3], [91, 3], [6, 181]]) {
      expect(await readLocation(found(lat, lng, 10))).toEqual({ kind: "unavailable" });
    }
  });
  it("tells denied, unavailable and timed out apart", async () => {
    expect(await readLocation(refused(1))).toEqual({ kind: "denied" });
    expect(await readLocation(refused(2))).toEqual({ kind: "unavailable" });
    expect(await readLocation(refused(3))).toEqual({ kind: "timeout" });
  });
  it("says unsupported when there is no location feature", async () => {
    expect(await readLocation(undefined)).toEqual({ kind: "unsupported" });
  });
  it("gives up if the phone never answers", async () => {
    vi.useFakeTimers();
    const reading = readLocation({ getCurrentPosition: () => {} });
    await vi.advanceTimersByTimeAsync(GIVE_UP_AFTER_MS);
    expect(await reading).toEqual({ kind: "timeout" });
  });
});
