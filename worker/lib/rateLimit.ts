// Cloudflare's rate-limiting binding (wrangler.jsonc "ratelimits", DECISIONS 058). It only slows abuse: the count is
// kept per Cloudflare location and is not exact. If it cannot answer, the request goes through, so a fault in the
// limiter can never stop a delivery. The 5-try PIN lock in D1 is the exact limit.

export async function overLimit(limiter: RateLimit | undefined, key: string | undefined): Promise<boolean> {
  if (!limiter || !key) return false;
  try {
    const { success } = await limiter.limit({ key });
    return !success;
  } catch (error) {
    // Message only: the key can be an IP address and is never logged.
    console.error("rate limit:", error instanceof Error ? error.message : "failed");
    return false;
  }
}
