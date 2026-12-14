"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { AnyCard } from "@/shared/card";
import type { Role } from "@/shared/status";
import { authed } from "./api";
import { type CardState, demoState, stateFromResult, tokenFromHash } from "./cardState";

export const SLOW_AFTER_MS = 5000;

const subscribeToHash = (callback: () => void) => {
  window.addEventListener("hashchange", callback);
  return () => window.removeEventListener("hashchange", callback);
};
// undefined on the server and during hydration: we do not know the link yet, so show "loading".
const readHash = (): string | undefined => window.location.hash;
const serverHash = (): string | undefined => undefined;

/**
 * Loads the card for the link in the address. Used by the customer, rider and vendor screens.
 * `markSeen` (customer only) tells the Worker once that a person opened the link, and only while the
 * page is visible, so a link-preview robot never counts.
 */
export function useCard<C extends AnyCard>(role: Role, options: { markSeen?: boolean } = {}) {
  const hash = useSyncExternalStore(subscribeToHash, readHash, serverHash);
  const token = hash === undefined ? undefined : tokenFromHash(hash);
  const [result, setResult] = useState<{ token: string; attempt: number; state: CardState } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    if (!token) return;
    let live = true;
    const slowTimer = setTimeout(() => live && setSlow(true), SLOW_AFTER_MS);
    authed<AnyCard>("GET", "/api/card", token).then((res) => {
      if (!live) return;
      clearTimeout(slowTimer);
      setResult({ token, attempt, state: stateFromResult(res, role) });
    });
    return () => {
      live = false;
      clearTimeout(slowTimer);
    };
  }, [token, attempt, role]);

  const retry = useCallback(() => {
    setSlow(false);
    setResult(null);
    setAttempt((n) => n + 1);
  }, []);

  /** Put a newer card on screen (after a confirm, or a conflict) without going back to loading. */
  const replace = useCallback(
    (card: C) => {
      if (token) setResult({ token, attempt, state: { kind: "ready", card } });
    },
    [token, attempt],
  );

  // Development only (removed from the production build): `#demo-offline` and friends show a message screen.
  const demo = process.env.NODE_ENV !== "production" && hash ? demoState(hash) : null;

  let state: CardState<C>;
  if (demo) state = demo as CardState<C>;
  else if (token === undefined) state = { kind: "loading", slow: false };
  else if (token === null) state = { kind: "unavailable" };
  else if (result && result.token === token && result.attempt === attempt) state = result.state as CardState<C>;
  else state = { kind: "loading", slow };

  const ready = state.kind === "ready";
  const sent = useRef<string | null>(null);
  useEffect(() => {
    if (!options.markSeen || !ready || !token || sent.current === token) return;
    const send = () => {
      if (sent.current === token || document.visibilityState !== "visible") return;
      sent.current = token;
      void authed("POST", "/api/card/seen", token); // a failure is not shown: it only affects "customer opened"
      document.removeEventListener("visibilitychange", send);
    };
    send();
    document.addEventListener("visibilitychange", send);
    return () => document.removeEventListener("visibilitychange", send);
  }, [options.markSeen, ready, token]);

  return { state, retry, replace, token: token ?? null };
}
