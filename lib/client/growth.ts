/**
 * Counts one tap on the "make your own" link. Nothing waits for it and a failure is ignored on purpose: the link must
 * open either way (DECISIONS 053). `keepalive` lets the request finish if the page is left straight after.
 */
export function countGrowthClick(): void {
  void fetch("/api/events/growth", { method: "POST", keepalive: true }).catch(() => {});
}
