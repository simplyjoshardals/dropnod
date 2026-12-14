// Turning "what came back from the Worker" into "which screen to show". Pure, so it is easy to test.
import type { AnyCard } from "@/shared/card";
import type { Role } from "@/shared/status";
import type { ApiResult } from "./api";

/** The part of the address after #, if it looks like one of our links. Anything else is null. */
export function tokenFromHash(hash: string): string | null {
  const text = hash.startsWith("#") ? hash.slice(1) : hash;
  return /^[A-Za-z0-9_.-]{20,160}$/.test(text) ? text : null;
}

export type FailureKind = "unavailable" | "offline" | "timeout" | "server-down" | "rate-limited";

export type CardState<C extends AnyCard = AnyCard> =
  | { kind: "loading"; slow: boolean }
  | { kind: "ready"; card: C }
  | { kind: FailureKind };

/**
 * `unavailable` covers every reason a link does not work (forged, expired, deleted, replaced, or for
 * another role). The screen never says which, because the server does not say either.
 */
export function stateFromResult(result: ApiResult<AnyCard>, role: Role): CardState {
  switch (result.kind) {
    case "offline":
      return { kind: "offline" };
    case "timeout":
      return { kind: "timeout" };
    case "ok":
      // A genuine link for another role (say the vendor's own link opened at /c/) is not this screen's.
      return result.data && result.data.role === role ? { kind: "ready", card: result.data } : { kind: "unavailable" };
    case "error":
      if (result.status === 429) return { kind: "rate-limited" };
      if (result.status === 400 || result.status === 403 || result.status === 404) return { kind: "unavailable" };
      return { kind: "server-down" };
  }
}

/**
 * Development only: open `/c/#demo-offline` (or demo-timeout, demo-server-down, demo-rate-limited,
 * demo-unavailable, demo-loading, demo-slow) to see a message screen without breaking anything.
 * The caller only uses this when NODE_ENV is not "production", so the built site cannot show them.
 */
export function demoState(hash: string): CardState | null {
  const name = (hash.startsWith("#") ? hash.slice(1) : hash).replace(/^demo-/, "");
  if (!hash.replace(/^#/, "").startsWith("demo-")) return null;
  if (name === "loading") return { kind: "loading", slow: false };
  if (name === "slow") return { kind: "loading", slow: true };
  const failures: FailureKind[] = ["unavailable", "offline", "timeout", "server-down", "rate-limited"];
  const found = failures.find((kind) => kind === name);
  return found ? { kind: found } : null;
}
