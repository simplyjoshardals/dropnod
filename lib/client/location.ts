// One GPS reading for "where should the rider stop?". Location is only ever read when asked for.

/** A reading less exact than this (in metres) is "weak": it could send the rider to the wrong street. */
export const WEAK_ACCURACY_M = 100;
/** Worse than this is a guess from the network or IP address. It cannot be saved at all. */
export const UNUSABLE_ACCURACY_M = 1000;
/** How long the phone may take to find a position once it is allowed to look. */
export const LOCATE_TIMEOUT_MS = 15_000;
/** The phone's own timeout does not count the permission question, so this one stops a button spinning for ever. */
export const GIVE_UP_AFTER_MS = 30_000;

export type LocationReading =
  | { kind: "good" | "weak"; lat: number; lng: number; accuracyM: number }
  /** No coordinates on purpose, so it cannot be sent. `accuracyM` is Infinity when the phone gave none. */
  | { kind: "too-rough"; accuracyM: number }
  /** The person said no, or the browser refused without asking (the X app). */
  | { kind: "denied" }
  | { kind: "unavailable" }
  | { kind: "timeout" }
  /** No location feature at all, or a page that is not https. */
  | { kind: "unsupported" };

type Locator = Pick<Geolocation, "getCurrentPosition">;

function fromCoords({ latitude, longitude, accuracy }: GeolocationCoordinates): LocationReading {
  // The phone's answer is outside input too. (Comparisons with NaN are false, so NaN is refused.)
  if (!(Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180)) return { kind: "unavailable" };
  const accuracyM = Number.isFinite(accuracy) && accuracy >= 0 ? Math.round(accuracy) : Infinity;
  if (accuracyM > UNUSABLE_ACCURACY_M) return { kind: "too-rough", accuracyM };
  return { kind: accuracyM <= WEAK_ACCURACY_M ? "good" : "weak", lat: latitude, lng: longitude, accuracyM };
}

/** 300 → "300 m", 1500 → "1.5 km", 50000 → "50 km". */
export function formatDistance(metres: number): string {
  if (metres < 1000) return `${metres} m`;
  const km = metres / 1000;
  return `${km < 10 ? Math.round(km * 10) / 10 : Math.round(km)} km`;
}

const browserLocator = (): Locator | undefined => (typeof navigator === "undefined" ? undefined : navigator.geolocation);

/** Never rejects: every way it can go is one of the kinds above. */
export function readLocation(locator: Locator | undefined = browserLocator()): Promise<LocationReading> {
  if (!locator) return Promise.resolve({ kind: "unsupported" });
  return new Promise((resolve) => {
    const giveUp = setTimeout(() => resolve({ kind: "timeout" }), GIVE_UP_AFTER_MS);
    const done = (reading: LocationReading) => {
      clearTimeout(giveUp);
      resolve(reading); // a second call is ignored by the Promise
    };
    locator.getCurrentPosition(
      (position) => done(fromCoords(position.coords)),
      // 1 = permission denied, 3 = timed out, anything else = no position.
      (error) => done({ kind: error.code === 1 ? "denied" : error.code === 3 ? "timeout" : "unavailable" }),
      { enableHighAccuracy: true, timeout: LOCATE_TIMEOUT_MS, maximumAge: 0 },
    );
  });
}
