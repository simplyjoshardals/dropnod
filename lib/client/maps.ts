/** A Google Maps directions link to the customer's pin. It needs no key. Null when there is no usable pin. */
export function directionsUrl(lat: number | null, lng: number | null): string | null {
  if (lat === null || lng === null || !(Math.abs(lat) <= 90 && Math.abs(lng) <= 180)) return null;
  return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
}
