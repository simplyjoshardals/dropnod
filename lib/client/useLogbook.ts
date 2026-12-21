"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { type Logbook, loadLogbook } from "./logbook";
import { loadPasses } from "./storage";
import { SLOW_AFTER_MS } from "./useCard";

type Loaded = Extract<Logbook, { kind: "loaded" }>;
/** `stale`: the latest check did worse than the one on screen, so the older list is still shown. */
export type LogbookView = { kind: "blocked" } | (Loaded & { stale: boolean });

const unchecked = (book: Loaded) => book.rows.filter((row) => row.kind === "unchecked").length;

/** What to show after a new check. A failed re-check must not wipe badges the vendor could already read. */
export function mergeLogbook(old: LogbookView | null, next: Logbook): LogbookView {
  if (next.kind === "blocked") return next;
  if (!old || old.kind === "blocked") return { ...next, stale: false };
  const removed = old.removed + next.removed; // the notice stays for as long as this screen does
  if (unchecked(next) <= unchecked(old)) return { ...next, removed, stale: false };
  const listed = new Set(next.rows.map((row) => row.pass.vendorLink));
  return { ...old, rows: old.rows.filter((row) => listed.has(row.pass.vendorLink)), removed, stale: true };
}

// Kept in memory while the page stays loaded, so coming back from a pass is instant and lands where the vendor was.
let lastView: LogbookView | null = null;
let lastScroll = 0;

export const rememberScroll = () => {
  lastScroll = window.scrollY;
};

export function forgetLogbook() {
  lastView = null;
  lastScroll = 0;
}

/** The last list, without passes deleted since. Null when there is nothing worth showing before the new check. */
function recall(): LogbookView | null {
  if (lastView?.kind !== "loaded") return null;
  const saved = new Set(loadPasses()?.map((pass) => pass.vendorLink));
  const rows = lastView.rows.filter((row) => saved.has(row.pass.vendorLink));
  return rows.length > 0 ? { ...lastView, rows, removed: 0 } : null;
}

/** The logbook for the screen. Checked again when the tab comes back or the phone reconnects, like a pass. */
export function useLogbook() {
  const [view, setView] = useState(recall);
  const [returnTo] = useState(() => (view ? lastScroll : null));
  const [slow, setSlow] = useState(false);
  const [checking, setChecking] = useState(false);
  const run = useRef(0);
  const busy = useRef(false);

  const load = useCallback(() => {
    const mine = ++run.current; // only the latest check may change the screen
    busy.current = true;
    void loadLogbook().then((next) => {
      if (mine !== run.current) return;
      busy.current = false;
      setChecking(false);
      setView((old) => mergeLogbook(old, next));
    });
  }, []);

  const checkAgain = useCallback(() => {
    if (busy.current) return;
    setChecking(true);
    load();
  }, [load]);

  useEffect(() => {
    if (view) lastView = view;
  }, [view]);

  useEffect(() => {
    load();
    const timer = setTimeout(() => setSlow(true), SLOW_AFTER_MS);
    return () => clearTimeout(timer);
  }, [load]);

  useEffect(() => {
    const onReturn = () => {
      if (document.visibilityState === "visible") checkAgain();
    };
    document.addEventListener("visibilitychange", onReturn);
    window.addEventListener("online", onReturn);
    return () => {
      document.removeEventListener("visibilitychange", onReturn);
      window.removeEventListener("online", onReturn);
    };
  }, [checkAgain]);

  return { view, returnTo, slow, checking, checkAgain };
}
