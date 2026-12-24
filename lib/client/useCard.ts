"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { AnyCard } from "@/shared/card";
import type { Role } from "@/shared/status";
import { authed } from "./api";
import { type CardState, demoState, stateFromResult, tokenFromHash } from "./cardState";
import { useHash } from "./useHash";

export const SLOW_AFTER_MS = 5000;

/**
 * Loads the card for the link in the address. Used by the customer, rider and vendor screens.
 * `markSeen` (customer only) tells the Worker once that a person opened the link, and only while the
 * page is visible, so a link-preview robot never counts.
 * `refreshOnReturn` keeps an open pass honest: it asks again when the tab comes back into view, the phone
 * reconnects, or the delivery time ends while the page is open, so an old "Go" does not linger.
 * `stale` is true when that check failed, or the phone went offline, and the old card is still shown;
 * `checkAgain` asks once more by hand, and `checking` is true while it runs. `refreshed` counts the checks that
 * got an answer, so a screen can drop something that was true only until the pass was read again (the vendor's
 * "Saved, now tell the customer" block). Putting a card on screen with `replace()` does not count.
 */
export function useCard<C extends AnyCard>(role: Role, options: { markSeen?: boolean; refreshOnReturn?: boolean } = {}) {
  const hash = useHash();
  const token = hash === undefined ? undefined : tokenFromHash(hash);
  const [result, setResult] = useState<{ token: string; attempt: number; state: CardState } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [slow, setSlow] = useState(false);
  const [stale, setStale] = useState(false);
  const [checking, setChecking] = useState(false);
  const [refreshed, setRefreshed] = useState(0);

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
    setStale(false);
    setResult(null);
    setAttempt((n) => n + 1);
  }, []);

  /** Put a newer card on screen (after a confirm, or a conflict) without going back to loading. */
  const replace = useCallback(
    (card: C) => {
      if (!token) return;
      setStale(false); // the server has just sent this card
      setResult({ token, attempt, state: { kind: "ready", card } });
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
  const checkAgain = useCallback(() => {
    if (!token) return;
    setChecking(true);
    void authed<AnyCard>("GET", "/api/card", token).then((res) => {
      const next = stateFromResult(res, role);
      // A link that stopped working replaces the pass. A failed check keeps it, and says it may be old.
      const answered = next.kind === "ready" || next.kind === "unavailable";
      setStale(!answered);
      setChecking(false);
      if (answered) {
        setResult({ token, attempt, state: next });
        setRefreshed((n) => n + 1);
      }
    });
  }, [token, attempt, role]);

  useEffect(() => {
    if (!options.refreshOnReturn || !ready || !token) return;
    const onReturn = () => {
      if (document.visibilityState === "visible") checkAgain();
    };
    document.addEventListener("visibilitychange", onReturn);
    window.addEventListener("online", onReturn);
    return () => {
      document.removeEventListener("visibilitychange", onReturn);
      window.removeEventListener("online", onReturn);
    };
  }, [options.refreshOnReturn, ready, token, checkAgain]);

  // Say the pass may be old as soon as the phone loses its connection, not only at the next check.
  useEffect(() => {
    if (!options.refreshOnReturn || !ready) return;
    const onOffline = () => setStale(true);
    window.addEventListener("offline", onOffline);
    return () => window.removeEventListener("offline", onOffline);
  }, [options.refreshOnReturn, ready]);

  // "You are offline" tries again by itself when the connection returns.
  const offline = state.kind === "offline";
  useEffect(() => {
    if (!offline) return;
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, [offline, retry]);

  // The delivery time can end while the page is open. Show that at once, even with no connection, then ask the server.
  const card = state.kind === "ready" ? state.card : null;
  useEffect(() => {
    if (!options.refreshOnReturn || !card) return;
    const left = (card.windowEnd - card.serverNow) * 1000;
    // setTimeout cannot wait longer than about 24 days; a pass never needs to.
    if (!(left > 0 && left < 2 ** 31)) return;
    const timer = setTimeout(() => {
      setResult((old) =>
        old?.state.kind === "ready"
          ? { ...old, state: { kind: "ready", card: { ...old.state.card, serverNow: old.state.card.windowEnd } } }
          : old,
      );
      checkAgain();
    }, left);
    return () => clearTimeout(timer);
  }, [options.refreshOnReturn, card, checkAgain]);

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

  return { state, retry, replace, stale, checking, checkAgain, refreshed, token: token ?? null };
}