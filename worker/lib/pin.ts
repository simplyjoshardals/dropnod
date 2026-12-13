/** A 4-digit delivery PIN, every value from 0000 to 9999 equally likely. */
export function randomPin(): string {
  // 2^32 is not a multiple of 10000, so throw away the top slice instead of using a biased `%`.
  const limit = Math.floor(0x1_0000_0000 / 10000) * 10000;
  const buffer = new Uint32Array(1);
  let n: number;
  do {
    crypto.getRandomValues(buffer);
    n = buffer[0];
  } while (n >= limit);
  return String(n % 10000).padStart(4, "0");
}
